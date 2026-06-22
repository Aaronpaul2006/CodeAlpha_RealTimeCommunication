import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import Navbar from '../components/Navbar';
import Whiteboard from '../components/Whiteboard';
import {
  Send,
  Users,
  ArrowLeft,
  MessageSquare,
  ShieldAlert,
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Monitor,
  Paperclip,
  Download,
  FileText,
  File,
  UploadCloud,
  Image as ImageIcon
} from 'lucide-react';

// Custom Video Renderer component for WebRTC streams
const VideoFeed = ({ stream, isMuted = false }) => {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={isMuted}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        backgroundColor: '#07050e',
        borderRadius: '12px'
      }}
    />
  );
};

const Room = () => {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const socket = useSocket();
  const { addToast } = useToast();

  // Socket chat / users state
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [activeUsers, setActiveUsers] = useState([]);
  const [socketError, setSocketError] = useState('');
  const [activeTab, setActiveTab] = useState('call'); // 'call' or 'board'

  // File sharing states
  const [sharedFiles, setSharedFiles] = useState([]);
  const [sidebarTab, setSidebarTab] = useState('participants'); // 'participants' or 'files'
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef(null);

  // WebRTC States
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState([]); // Array of { socketId, name, stream }
  const [isAudioActive, setIsAudioActive] = useState(true);
  const [isVideoActive, setIsVideoActive] = useState(true);
  const [mediaError, setMediaError] = useState('');

  // Refs for WebRTC connections
  const localStreamRef = useRef(null);
  const peerConnections = useRef({}); // { socketId: RTCPeerConnection }
  const iceCandidatesQueue = useRef({}); // { socketId: [candidates] }
  const messagesEndRef = useRef(null);

  // Screen Sharing State and Ref
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const screenStreamRef = useRef(null);

  // Scroll to bottom of chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Phase 1: Initialize User Camera/Microphone media stream
  useEffect(() => {
    let active = true;

    const startMedia = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 360 },
          audio: true,
        });

        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        localStreamRef.current = stream;
        setLocalStream(stream);
        setMediaError('');
      } catch (err) {
        console.error('Error acquiring user media:', err);
        setMediaError('Could not access camera/microphone. Please verify browser permissions.');
      }
    };

    startMedia();

    return () => {
      active = false;
      // Close media tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      // Close all peer connections
      Object.keys(peerConnections.current).forEach((peerSocketId) => {
        if (peerConnections.current[peerSocketId]) {
          peerConnections.current[peerSocketId].close();
        }
      });
      peerConnections.current = {};
    };
  }, []);

  // Helper: Create RTCPeerConnection for a peer
  const createPeerConnection = (peerSocketId, peerName) => {
    if (peerConnections.current[peerSocketId]) {
      return peerConnections.current[peerSocketId];
    }

    console.log(`Creating RTCPeerConnection for ${peerName} (${peerSocketId})`);
    
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' }
      ]
    });

    // Add local media tracks to connection (checking screen share first)
    let videoTrackAdded = false;

    if (screenStreamRef.current) {
      const screenTrack = screenStreamRef.current.getVideoTracks()[0];
      if (screenTrack) {
        pc.addTrack(screenTrack, screenStreamRef.current);
        videoTrackAdded = true;
      }
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        if (track.kind === 'video') {
          if (!videoTrackAdded) {
            pc.addTrack(track, localStreamRef.current);
            videoTrackAdded = true;
          }
        } else {
          pc.addTrack(track, localStreamRef.current);
        }
      });
    }

    // ICE Candidate handler: send to peer
    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('send_ice_candidate', {
          to: peerSocketId,
          candidate: event.candidate,
        });
      }
    };

    // Track handler: receive remote audio/video tracks
    pc.ontrack = (event) => {
      console.log(`Received remote media tracks from ${peerName}`);
      const remoteStream = event.streams[0];
      setRemoteStreams((prev) => {
        const exists = prev.some((item) => item.socketId === peerSocketId);
        if (exists) {
          return prev.map((item) =>
            item.socketId === peerSocketId ? { ...item, stream: remoteStream } : item
          );
        }
        return [
          ...prev,
          {
            socketId: peerSocketId,
            name: peerName,
            stream: remoteStream,
          },
        ];
      });
    };

    // Connection state state-tracking
    pc.onconnectionstatechange = () => {
      console.log(`WebRTC Connection State for ${peerName}: ${pc.connectionState}`);
      if (
        pc.connectionState === 'disconnected' ||
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed'
      ) {
        cleanupPeer(peerSocketId);
      }
    };

    peerConnections.current[peerSocketId] = pc;
    return pc;
  };

  // Helper: Cleanup peer records
  const cleanupPeer = (peerSocketId) => {
    const pc = peerConnections.current[peerSocketId];
    if (pc) {
      pc.close();
      delete peerConnections.current[peerSocketId];
    }
    delete iceCandidatesQueue.current[peerSocketId];
    setRemoteStreams((prev) => prev.filter((item) => item.socketId !== peerSocketId));
  };

  // Helper: Process ICE Candidates saved in queue
  const processQueuedCandidates = async (peerSocketId) => {
    const pc = peerConnections.current[peerSocketId];
    const queue = iceCandidatesQueue.current[peerSocketId];
    if (pc && queue) {
      console.log(`Processing ${queue.length} queued ICE candidates for: ${peerSocketId}`);
      for (const candidate of queue) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.error('Error adding queued ICE Candidate:', e);
        }
      }
      delete iceCandidatesQueue.current[peerSocketId];
    }
  };

  // Phase 2: Handle Socket Signalling and Chat operations (triggered once local media and socket are ready)
  useEffect(() => {
    if (!socket || !localStream) {
      if (!socket) setSocketError('Initializing connection to servers...');
      return;
    }
    setSocketError('');

    // 1. Join room channels
    socket.emit('join_room', { roomId });

    // Fetch room files on join
    const fetchRoomFiles = async () => {
      try {
        const response = await fetch(`/api/files/room/${roomId}`, {
          headers: {
            'Authorization': `Bearer ${user.token}`
          }
        });
        if (response.ok) {
          const filesData = await response.json();
          setSharedFiles(filesData);
        }
      } catch (err) {
        console.error('Error fetching room files:', err);
      }
    };

    fetchRoomFiles();

    // 2. WebRTC signalling: Existing peer handles new peer join (me -> newly joined peer)
    const handleUserJoined = async ({ socketId, name, message }) => {
      console.log(`User joined room socket: ${name} (${socketId})`);
      
      // Add system message to log
      setMessages((prev) => [
        ...prev,
        { id: Math.random().toString(), message, type: 'system' },
      ]);

      addToast(`${name} has joined the lounge`, 'info');

      // Initiate connection & create offer to new peer
      const pc = createPeerConnection(socketId, name);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('send_offer', { to: socketId, offer });
      } catch (err) {
        console.error('Error creating local offer:', err);
      }
    };

    // 3. WebRTC signalling: Handle offer from existing peer
    const handleReceiveOffer = async ({ from, offer, name }) => {
      console.log(`Received WebRTC offer from: ${name} (${from})`);
      const pc = createPeerConnection(from, name);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('send_answer', { to: from, answer });
        
        await processQueuedCandidates(from);
      } catch (err) {
        console.error('Error accepting offer/answering:', err);
      }
    };

    // 4. WebRTC signalling: Handle answer from peer
    const handleReceiveAnswer = async ({ from, answer }) => {
      console.log(`Received WebRTC answer from: ${from}`);
      const pc = peerConnections.current[from];
      if (pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await processQueuedCandidates(from);
        } catch (err) {
          console.error('Error setting remote answer:', err);
        }
      }
    };

    // 5. WebRTC signalling: Handle incoming ICE candidate
    const handleReceiveIceCandidate = async ({ from, candidate }) => {
      const pc = peerConnections.current[from];
      if (pc) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (err) {
            console.error('Error registering candidate:', err);
          }
        } else {
          // If remote description is not set yet, store it in queue
          if (!iceCandidatesQueue.current[from]) {
            iceCandidatesQueue.current[from] = [];
          }
          iceCandidatesQueue.current[from].push(candidate);
        }
      }
    };

    // 6. Handle peer disconnection
    const handleUserLeft = ({ socketId, message }) => {
      console.log(`User left room: ${socketId}`);
      cleanupPeer(socketId);
      setMessages((prev) => [
        ...prev,
        { id: Math.random().toString(), message, type: 'system' },
      ]);
      addToast(message, 'info');
    };

    // 7. Chat: Message log receiver
    const handleReceiveMessage = (msg) => {
      setMessages((prev) => [...prev, { ...msg, type: 'user' }]);
    };

    // 8. Chat: Participants list receiver
    const handleActiveUsers = (users) => {
      setActiveUsers(users);
    };

    // 9. File Sharing: notification listener
    const handleFileShared = (fileData) => {
      setSharedFiles((prev) => {
        if (prev.some((f) => f.filename === fileData.filename)) {
          return prev;
        }
        return [...prev, fileData];
      });

      // Insert system alert to chat
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          message: `${fileData.uploadedBy} shared a file: ${fileData.originalName}`,
          type: 'system'
        }
      ]);

      addToast(`${fileData.uploadedBy} shared a file: ${fileData.originalName}`, 'success');
    };

    // Register all socket listeners
    socket.on('user_joined', handleUserJoined);
    socket.on('receive_offer', handleReceiveOffer);
    socket.on('receive_answer', handleReceiveAnswer);
    socket.on('receive_ice_candidate', handleReceiveIceCandidate);
    socket.on('user_left', handleUserLeft);
    socket.on('receive_message', handleReceiveMessage);
    socket.on('active_users', handleActiveUsers);
    socket.on('file-shared', handleFileShared);

    return () => {
      socket.emit('leave_room', { roomId });
      socket.off('user_joined', handleUserJoined);
      socket.off('receive_offer', handleReceiveOffer);
      socket.off('receive_answer', handleReceiveAnswer);
      socket.off('receive_ice_candidate', handleReceiveIceCandidate);
      socket.off('user_left', handleUserLeft);
      socket.off('receive_message', handleReceiveMessage);
      socket.off('active_users', handleActiveUsers);
      socket.off('file-shared', handleFileShared);

      // Clean up WebRTC peer structures on room leave/change
      Object.keys(peerConnections.current).forEach((peerSocketId) => {
        cleanupPeer(peerSocketId);
      });
    };
  }, [socket, localStream, roomId]);

  // Audio/Mic toggler
  const toggleAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioActive(audioTrack.enabled);
      }
    }
  };

  // Video/Camera toggler
  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoActive(videoTrack.enabled);
      }
    }
  };

  // Screen sharing initiator
  const startScreenShare = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true
      });

      screenStreamRef.current = stream;
      const screenTrack = stream.getVideoTracks()[0];

      // Handle user stopping screen share from the browser's overlay bar
      screenTrack.onended = () => {
        stopScreenShare();
      };

      // Replace video track in all active peer connections
      Object.keys(peerConnections.current).forEach((peerSocketId) => {
        const pc = peerConnections.current[peerSocketId];
        if (pc) {
          const senders = pc.getSenders();
          const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(screenTrack);
          }
        }
      });

      setIsScreenSharing(true);
    } catch (err) {
      console.error('Error starting screen share:', err);
    }
  };

  // Screen sharing stopper
  const stopScreenShare = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }

    // Get original camera video track
    const cameraTrack = localStreamRef.current
      ? localStreamRef.current.getVideoTracks()[0]
      : null;

    // Replace back with camera track in peer connections
    Object.keys(peerConnections.current).forEach((peerSocketId) => {
      const pc = peerConnections.current[peerSocketId];
      if (pc) {
        const senders = pc.getSenders();
        const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
        if (videoSender && cameraTrack) {
          videoSender.replaceTrack(cameraTrack);
        }
      }
    });

    setIsScreenSharing(false);
  };

  // Get file type icon based on extension
  const getFileIcon = (fileName) => {
    const ext = fileName.split('.').pop().toLowerCase();
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
      return <ImageIcon size={16} color="var(--accent-cyan)" />;
    }
    if (ext === 'pdf') {
      return <FileText size={16} color="var(--accent-rose)" />;
    }
    return <File size={16} color="var(--text-secondary)" />;
  };

  // File upload HTTP pipeline
  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Client limitation 10MB
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('File size exceeds the 10MB limit');
      return;
    }

    setUploading(true);
    setUploadError('');

    const formData = new FormData();
    formData.append('file', file);
    formData.append('roomId', roomId);

    try {
      const response = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${user.token}`
        },
        body: formData
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'File upload failed');
      }

      const newShare = {
        id: data._id,
        filename: data.filename,
        originalName: data.originalName,
        url: data.url,
        uploadedBy: user.name
      };

      setSharedFiles((prev) => [...prev, newShare]);
      addToast('File uploaded and shared successfully', 'success');

      // Notify other peers in room
      if (socket) {
        socket.emit('file-shared', {
          roomId,
          filename: data.filename,
          originalName: data.originalName,
          url: data.url
        });
      }
    } catch (err) {
      console.error('Error sharing file:', err);
      setUploadError(err.message || 'Failed to upload attachment');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Sending Chat message handler
  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!message.trim() || !socket) return;

    socket.emit('send_message', {
      roomId,
      message: message.trim(),
    });

    setMessage('');
  };

  if (!socket || (!localStream && !mediaError)) {
    return (
      <div style={{
        height: '100vh',
        width: '100vw',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-primary)',
        color: 'var(--text-primary)'
      }}>
        <div className="spinner" />
        <h3 style={{ marginBottom: '8px', fontFamily: 'Outfit, sans-serif' }}>Connecting to Room</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          {!localStream ? 'Acquiring camera and microphone permissions...' : 'Connecting to signaling server...'}
        </p>
      </div>
    );
  }

  return (
    <div style={{
      height: '100vh',
      padding: '20px',
      display: 'flex',
      flexDirection: 'column',
      maxWidth: '1440px',
      margin: '0 auto',
      overflow: 'hidden'
    }}>
      <Navbar />
      {/* Top Header */}
      <div className="glass-panel" style={{
        padding: '12px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1 }}>
          <button
            onClick={() => navigate('/')}
            className="btn btn-secondary"
            style={{ padding: '8px 12px', display: 'flex', gap: '4px' }}
          >
            <ArrowLeft size={16} />
            Back
          </button>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>VIDEO ROOM</span>
            <h2 style={{ fontSize: '1.2rem', fontFamily: 'Outfit, sans-serif' }}>{roomId}</h2>
          </div>
        </div>

        {/* Tab Selectors */}
        <div style={{
          display: 'flex',
          background: 'rgba(0, 0, 0, 0.25)',
          padding: '4px',
          borderRadius: '8px',
          border: '1px solid var(--border-glass)',
          gap: '4px'
        }}>
          <button
            onClick={() => setActiveTab('call')}
            className="btn"
            style={{
              padding: '6px 16px',
              fontSize: '0.85rem',
              background: activeTab === 'call' ? 'var(--bg-glass-hover)' : 'transparent',
              border: 'none',
              borderRadius: '6px',
              color: activeTab === 'call' ? 'white' : 'var(--text-secondary)',
              fontWeight: activeTab === 'call' ? 600 : 400
            }}
          >
            Call Lounge
          </button>
          <button
            onClick={() => setActiveTab('board')}
            className="btn"
            style={{
              padding: '6px 16px',
              fontSize: '0.85rem',
              background: activeTab === 'board' ? 'var(--bg-glass-hover)' : 'transparent',
              border: 'none',
              borderRadius: '6px',
              color: activeTab === 'board' ? 'white' : 'var(--text-secondary)',
              fontWeight: activeTab === 'board' ? 600 : 400
            }}
          >
            Collaborative Board
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', justifyContent: 'flex-end', flex: 1 }}>
          <Users size={16} color="var(--accent-cyan)" />
          <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            {activeUsers.length} In Lounge
          </span>
        </div>
      </div>

      {/* Errors (Socket or permissions) */}
      {(socketError || mediaError) && (
        <div style={{
          background: 'rgba(244, 63, 94, 0.1)',
          border: '1px solid rgba(244, 63, 94, 0.2)',
          color: '#fda4af',
          padding: '10px 16px',
          borderRadius: '8px',
          fontSize: '0.85rem',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          justifyContent: 'center'
        }}>
          <ShieldAlert size={16} />
          <span>{mediaError || socketError}</span>
        </div>
      )}

      {/* Main split dashboard panel */}
      <div className="room-layout" style={{
        flex: 1,
        display: 'grid',
        gap: '20px',
        minHeight: 0
      }}>
        
        {/* Left Column: Local & Remote Video Streams */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {activeTab === 'call' ? (
            /* Dynamic Video Grid */
            <div style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: remoteStreams.length === 0
                ? '1fr'
                : 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '16px',
              alignItems: 'center',
              justifyContent: 'center',
              overflowY: 'auto',
              padding: '10px',
              backgroundColor: 'rgba(0, 0, 0, 0.2)',
              borderRadius: '16px',
              border: '1px solid var(--border-glass)',
              marginBottom: '16px'
            }}>
              {/* Local Video panel */}
              <div className="glass-panel" style={{
                position: 'relative',
                aspectRatio: '16/9',
                overflow: 'hidden',
                borderRadius: '12px',
                border: isVideoActive ? '1px solid rgba(139, 92, 246, 0.25)' : '1px solid var(--border-glass)',
                boxShadow: isVideoActive ? 'var(--shadow-neon-violet)' : 'none',
                maxWidth: remoteStreams.length === 0 ? '640px' : '100%',
                margin: remoteStreams.length === 0 ? '0 auto' : 'unset',
                width: '100%'
              }}>
                {isScreenSharing && screenStreamRef.current ? (
                  <VideoFeed stream={screenStreamRef.current} isMuted={true} />
                ) : localStream && isVideoActive ? (
                  <VideoFeed stream={localStream} isMuted={true} />
                ) : (
                  <div style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#07050e',
                    color: 'var(--text-secondary)'
                  }}>
                    <VideoOff size={42} color="var(--accent-rose)" style={{ marginBottom: '8px' }} />
                    <span style={{ fontSize: '0.9rem' }}>Camera Disabled</span>
                  </div>
                )}

                {/* Pulsing screen share tag */}
                {isScreenSharing && (
                  <div style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    background: 'rgba(244, 63, 94, 0.95)',
                    color: 'white',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    zIndex: 10,
                    animation: 'pulse 2s infinite',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'white' }} />
                    Sharing Screen
                  </div>
                )}
                <style>{`
                  @keyframes pulse {
                    0% { opacity: 0.7; }
                    50% { opacity: 1; }
                    100% { opacity: 0.7; }
                  }
                `}</style>
                {/* Profile tag label */}
                <div style={{
                  position: 'absolute',
                  bottom: '10px',
                  left: '10px',
                  background: 'rgba(0, 0, 0, 0.65)',
                  backdropFilter: 'blur(4px)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <span style={{ fontWeight: 600 }}>{user?.name} (You)</span>
                  {!isAudioActive && <MicOff size={12} color="var(--accent-rose)" />}
                </div>
              </div>

              {/* Remote Peer Video panels */}
              {remoteStreams.map((peer) => (
                <div key={peer.socketId} className="glass-panel" style={{
                  position: 'relative',
                  aspectRatio: '16/9',
                  overflow: 'hidden',
                  borderRadius: '12px',
                  width: '100%'
                }}>
                  <VideoFeed stream={peer.stream} isMuted={false} />
                  
                  {/* Profile tag label */}
                  <div style={{
                    position: 'absolute',
                    bottom: '10px',
                    left: '10px',
                    background: 'rgba(0, 0, 0, 0.65)',
                    backdropFilter: 'blur(4px)',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    <span style={{ fontWeight: 600 }}>{peer.name}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Collaborative Whiteboard Canvas */
            <div style={{ flex: 1, display: 'flex', marginBottom: '16px', minHeight: 0 }}>
              <Whiteboard socket={socket} roomId={roomId} />
            </div>
          )}

          {/* Video controls bottom toolbar */}
          <div className="glass-panel" style={{
            padding: '12px 24px',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '16px'
          }}>
            {/* Audio Toggle Button */}
            <button
              onClick={toggleAudio}
              className="btn"
              style={{
                background: isAudioActive
                  ? 'linear-gradient(135deg, var(--accent-violet) 0%, #7c3aed 100%)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: isAudioActive ? 'none' : '1px solid var(--border-glass)',
                color: isAudioActive ? 'white' : 'var(--accent-rose)',
                borderRadius: '50%',
                width: '46px',
                height: '46px',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={isAudioActive ? 'Mute Microphone' : 'Unmute Microphone'}
            >
              {isAudioActive ? <Mic size={20} /> : <MicOff size={20} />}
            </button>

            {/* Video Toggle Button */}
            <button
              onClick={toggleVideo}
              className="btn"
              style={{
                background: isVideoActive
                  ? 'linear-gradient(135deg, var(--accent-cyan) 0%, #0891b2 100%)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: isVideoActive ? 'none' : '1px solid var(--border-glass)',
                color: isVideoActive ? 'white' : 'var(--accent-rose)',
                borderRadius: '50%',
                width: '46px',
                height: '46px',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={isVideoActive ? 'Disable Camera' : 'Enable Camera'}
            >
              {isVideoActive ? <Video size={20} /> : <VideoOff size={20} />}
            </button>

            {/* Screen Share Button */}
            <button
              onClick={isScreenSharing ? stopScreenShare : startScreenShare}
              className="btn"
              style={{
                background: isScreenSharing
                  ? 'linear-gradient(135deg, var(--accent-cyan) 0%, #0891b2 100%)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: isScreenSharing ? 'none' : '1px solid var(--border-glass)',
                color: isScreenSharing ? 'white' : 'var(--text-primary)',
                borderRadius: '50%',
                width: '46px',
                height: '46px',
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              <Monitor size={20} />
            </button>

            {/* Red phone hangup button */}
            <button
              onClick={() => navigate('/')}
              className="btn btn-danger"
              style={{
                borderRadius: '24px',
                padding: '10px 24px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <PhoneOff size={16} />
              Leave Call
            </button>
          </div>
        </div>

        {/* Right Column: Stacked Sidebar details (Participants + Chat Box) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%', minHeight: 0 }}>
          
          {/* Active online participants / Shared files tab card (Top 35% height) */}
          <div className="glass-panel" style={{
            padding: '16px 20px',
            display: 'flex',
            flexDirection: 'column',
            height: '35%',
            overflow: 'hidden'
          }}>
            {/* Sidebar Tabs */}
            <div style={{
              display: 'flex',
              background: 'rgba(0, 0, 0, 0.2)',
              padding: '2px',
              borderRadius: '6px',
              border: '1px solid var(--border-glass)',
              marginBottom: '12px',
              gap: '2px'
            }}>
              <button
                onClick={() => setSidebarTab('participants')}
                className="btn"
                style={{
                  flex: 1,
                  padding: '4px 8px',
                  fontSize: '0.75rem',
                  background: sidebarTab === 'participants' ? 'var(--bg-glass-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: '4px',
                  color: sidebarTab === 'participants' ? 'white' : 'var(--text-secondary)',
                  fontWeight: sidebarTab === 'participants' ? 600 : 400
                }}
              >
                Lounge ({activeUsers.length})
              </button>
              <button
                onClick={() => setSidebarTab('files')}
                className="btn"
                style={{
                  flex: 1,
                  padding: '4px 8px',
                  fontSize: '0.75rem',
                  background: sidebarTab === 'files' ? 'var(--bg-glass-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: '4px',
                  color: sidebarTab === 'files' ? 'white' : 'var(--text-secondary)',
                  fontWeight: sidebarTab === 'files' ? 600 : 400
                }}
              >
                Files ({sharedFiles.length})
              </button>
            </div>
            
            {sidebarTab === 'participants' ? (
              /* Online Users list */
              <div style={{
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}>
                {activeUsers.map((activeUser) => {
                  const isMe = activeUser.userId === user?._id;
                  return (
                    <div
                      key={activeUser.socketId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        background: isMe ? 'rgba(139, 92, 246, 0.05)' : 'transparent',
                        border: isMe ? '1px solid rgba(139, 92, 246, 0.12)' : '1px solid transparent'
                      }}
                    >
                      <div style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: '#10b981',
                        boxShadow: '0 0 6px #10b981'
                      }} />
                      <span style={{
                        fontSize: '0.8rem',
                        fontWeight: isMe ? 600 : 400,
                        color: isMe ? 'var(--text-primary)' : 'var(--text-secondary)'
                      }}>
                        {activeUser.name} {isMe && '(You)'}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Shared Files list */
              <div style={{
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                {sharedFiles.length === 0 ? (
                  <div style={{
                    margin: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '6px',
                    color: 'var(--text-muted)'
                  }}>
                    <UploadCloud size={20} />
                    <span style={{ fontSize: '0.75rem' }}>No shared files yet.</span>
                  </div>
                ) : (
                  sharedFiles.map((file) => (
                    <a
                      key={file.id || file.filename}
                      href={file.url}
                      download
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        background: 'rgba(255, 255, 255, 0.02)',
                        border: '1px solid var(--border-glass)',
                        textDecoration: 'none',
                        color: 'inherit',
                        transition: 'var(--transition-fast)'
                      }}
                      className="file-item-hover"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', flex: 1 }}>
                        {getFileIcon(file.originalName)}
                        <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
                          <span style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}>
                            {file.originalName}
                          </span>
                          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            Uploaded by {file.uploadedBy}
                          </span>
                        </div>
                      </div>
                      <Download size={12} style={{ flexShrink: 0, opacity: 0.7, marginLeft: '6px' }} />
                    </a>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Text message chat card (Bottom 65% height) */}
          <div className="glass-panel" style={{
            display: 'flex',
            flexDirection: 'column',
            height: '65%',
            overflow: 'hidden'
          }}>
            {/* Messages log list */}
            <div style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}>
              {messages.length === 0 ? (
                <div style={{
                  margin: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  color: 'var(--text-muted)'
                }}>
                  <MessageSquare size={28} />
                  <p style={{ fontSize: '0.8rem', textAlign: 'center' }}>Lounge chat is empty.</p>
                </div>
              ) : (
                messages.map((msg) => {
                  if (msg.type === 'system') {
                    return (
                      <div
                        key={msg.id}
                        style={{
                          textAlign: 'center',
                          fontSize: '0.75rem',
                          color: 'var(--text-muted)',
                          padding: '4px 10px',
                          background: 'rgba(255, 255, 255, 0.02)',
                          borderRadius: '12px',
                          alignSelf: 'center'
                        }}
                      >
                        {msg.message}
                      </div>
                    );
                  }

                  const isMe = msg.userId === user?._id;

                  return (
                    <div
                      key={msg.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignSelf: isMe ? 'flex-end' : 'flex-start',
                        maxWidth: '85%'
                      }}
                    >
                      {/* Peer Sender Label */}
                      {!isMe && (
                        <span style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-secondary)',
                          marginBottom: '2px',
                          marginLeft: '6px',
                          fontWeight: 600
                        }}>
                          {msg.name}
                        </span>
                      )}

                      {/* Chat text bubble */}
                      <div style={{
                        padding: '10px 14px',
                        borderRadius: isMe ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                        background: isMe
                          ? 'linear-gradient(135deg, var(--accent-violet) 0%, #7c3aed 100%)'
                          : 'rgba(255, 255, 255, 0.05)',
                        border: isMe ? 'none' : '1px solid var(--border-glass)',
                        color: 'var(--text-primary)',
                        fontSize: '0.85rem',
                        lineHeight: '1.4',
                        wordBreak: 'break-word'
                      }}>
                        {msg.message}
                      </div>

                      {/* Timestamp */}
                      <span style={{
                        fontSize: '0.65rem',
                        color: 'var(--text-muted)',
                        marginTop: '2px',
                        alignSelf: isMe ? 'flex-end' : 'flex-start',
                        marginRight: isMe ? '2px' : '0',
                        marginLeft: isMe ? '0' : '2px'
                      }}>
                        {msg.time}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Chat submit panel */}
            <form onSubmit={handleSendMessage} style={{
              padding: '12px 16px',
              borderTop: '1px solid var(--border-glass)',
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
              position: 'relative'
            }}>
              {/* Hidden attachment file input picker */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />

              {/* Clip trigger button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="btn"
                style={{
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  padding: 0,
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid var(--border-glass)',
                  color: uploading ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
                title="Attach File"
              >
                {uploading ? (
                  <div style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    border: '2px solid rgba(255, 255, 255, 0.1)',
                    borderTopColor: 'var(--accent-cyan)',
                    animation: 'spin 1s linear infinite'
                  }} />
                ) : (
                  <Paperclip size={14} />
                )}
              </button>

              {/* Upload errors or warnings indicator inside chat bar */}
              {uploadError && (
                <div style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: '16px',
                  background: 'var(--bg-glass-card)',
                  border: '1px solid rgba(244, 63, 94, 0.3)',
                  color: '#fda4af',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: 'var(--shadow-premium)',
                  zIndex: 99
                }}>
                  <ShieldAlert size={12} />
                  <span>{uploadError}</span>
                  <button 
                    type="button" 
                    onClick={() => setUploadError('')} 
                    style={{ 
                      background: 'none', 
                      border: 'none', 
                      color: 'inherit', 
                      cursor: 'pointer', 
                      marginLeft: '6px', 
                      fontSize: '0.85rem', 
                      fontWeight: 600 
                    }}
                  >
                    ×
                  </button>
                </div>
              )}

              <input
                type="text"
                className="form-input"
                placeholder={uploading ? "Sharing file attachment..." : "Message lounge..."}
                disabled={uploading}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                style={{
                  borderRadius: '20px',
                  paddingLeft: '14px',
                  paddingTop: '8px',
                  paddingBottom: '8px',
                  fontSize: '0.85rem',
                  background: 'rgba(255, 255, 255, 0.03)'
                }}
              />
              <button
                type="submit"
                disabled={uploading}
                className="btn btn-primary"
                style={{
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  padding: 0,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Room;
