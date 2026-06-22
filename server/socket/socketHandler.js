const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Keep track of active users in each room: { roomId: [{ socketId, name, userId }] }
const activeRooms = {};

const socketHandler = (io) => {
  // Option: Socket.io authentication middleware
  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.headers['x-auth-token'];
    
    if (!token) {
      return next(new Error('Authentication error: No token provided'));
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'supersecretjwtkey12345!');
      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }
      
      // Store user details directly on the socket instance
      socket.user = user;
      next();
    } catch (err) {
      next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.user.name} (${socket.id})`);

    // Handle joining a room
    socket.on('join_room', ({ roomId }) => {
      socket.join(roomId);
      console.log(`User ${socket.user.name} joined room: ${roomId}`);

      // Initialize room array if it doesn't exist
      if (!activeRooms[roomId]) {
        activeRooms[roomId] = [];
      }

      // Avoid adding duplicate connections for the same socket in the list
      if (!activeRooms[roomId].some((u) => u.socketId === socket.id)) {
        activeRooms[roomId].push({
          socketId: socket.id,
          name: socket.user.name,
          userId: socket.user._id,
        });
      }

      // Notify others in the room
      socket.to(roomId).emit('user_joined', {
        socketId: socket.id,
        name: socket.user.name,
        message: `${socket.user.name} has joined the chat.`,
      });

      // Send the current list of active users to the joining user and others
      io.in(roomId).emit('active_users', activeRooms[roomId]);
    });

    // Handle incoming chat messages
    socket.on('send_message', ({ roomId, message }) => {
      const payload = {
        id: `${socket.id}-${Date.now()}`,
        name: socket.user.name,
        userId: socket.user._id,
        message,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      // Broadcast message to everyone in the room
      io.in(roomId).emit('receive_message', payload);
    });

    // Handle WebRTC signaling events
    socket.on('send_offer', ({ to, offer }) => {
      io.to(to).emit('receive_offer', {
        from: socket.id,
        offer,
        name: socket.user.name,
      });
    });

    socket.on('send_answer', ({ to, answer }) => {
      io.to(to).emit('receive_answer', {
        from: socket.id,
        answer,
      });
    });

    socket.on('send_ice_candidate', ({ to, candidate }) => {
      io.to(to).emit('receive_ice_candidate', {
        from: socket.id,
        candidate,
      });
    });

    // Handle Collaborative Whiteboard events
    socket.on('draw-start', ({ roomId, x, y, color, size, tool }) => {
      socket.to(roomId).emit('draw-start', {
        userId: socket.id,
        x,
        y,
        color,
        size,
        tool
      });
    });

    socket.on('draw-move', ({ roomId, x, y, color, size, tool }) => {
      socket.to(roomId).emit('draw-move', {
        userId: socket.id,
        x,
        y,
        color,
        size,
        tool
      });
    });

    socket.on('draw-end', ({ roomId }) => {
      socket.to(roomId).emit('draw-end', {
        userId: socket.id
      });
    });

    socket.on('clear-board', ({ roomId }) => {
      socket.to(roomId).emit('clear-board');
    });

    // Handle file sharing notifications
    socket.on('file-shared', ({ roomId, filename, originalName, url }) => {
      socket.to(roomId).emit('file-shared', {
        filename,
        originalName,
        url,
        uploadedBy: socket.user.name
      });
    });

    // Handle explicit leaving of a room
    socket.on('leave_room', ({ roomId }) => {
      socket.leave(roomId);
      console.log(`User ${socket.user.name} left room: ${roomId}`);

      if (activeRooms[roomId]) {
        activeRooms[roomId] = activeRooms[roomId].filter(
          (u) => u.socketId !== socket.id
        );

        // Notify others
        socket.to(roomId).emit('user_left', {
          name: socket.user.name,
          message: `${socket.user.name} has left the chat.`,
        });

        // Send updated active user list
        io.in(roomId).emit('active_users', activeRooms[roomId]);

        // Clean up empty room key to free memory
        if (activeRooms[roomId].length === 0) {
          delete activeRooms[roomId];
        }
      }
    });

    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.user.name} (${socket.id})`);

      // Search all rooms to clean up the disconnected socket
      Object.keys(activeRooms).forEach((roomId) => {
        const isParticipant = activeRooms[roomId].some(
          (u) => u.socketId === socket.id
        );

        if (isParticipant) {
          activeRooms[roomId] = activeRooms[roomId].filter(
            (u) => u.socketId !== socket.id
          );

          socket.to(roomId).emit('user_left', {
            name: socket.user.name,
            message: `${socket.user.name} has left the chat (disconnected).`,
          });

          io.in(roomId).emit('active_users', activeRooms[roomId]);

          if (activeRooms[roomId].length === 0) {
            delete activeRooms[roomId];
          }
        }
      });
    });
  });
};

module.exports = socketHandler;
