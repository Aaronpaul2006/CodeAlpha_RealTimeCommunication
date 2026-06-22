import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const { user } = useAuth();

  useEffect(() => {
    // Connect socket if user is authenticated
    if (user && user.token) {
      // Setup socket.io client connection to backend
      const newSocket = io(window.location.origin, {
        auth: {
          token: user.token,
        },
        autoConnect: true,
      });

      setSocket(newSocket);

      newSocket.on('connect', () => {
        console.log('Connected to socket server');
      });

      newSocket.on('connect_error', (error) => {
        console.error('Socket connection error:', error.message);
      });

      // Cleanup on unmount or user change
      return () => {
        newSocket.disconnect();
        setSocket(null);
        console.log('Disconnected from socket server');
      };
    }
  }, [user]);

  return (
    <SocketContext.Provider value={socket}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  return useContext(SocketContext);
};
