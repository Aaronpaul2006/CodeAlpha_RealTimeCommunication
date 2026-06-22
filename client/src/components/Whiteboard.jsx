import React, { useRef, useState, useEffect } from 'react';
import { Pencil, Eraser, Trash2 } from 'lucide-react';

const Whiteboard = ({ socket, roomId }) => {
  const canvasRef = useRef(null);
  const [color, setColor] = useState('#8b5cf6'); // Default neon violet
  const [size, setSize] = useState(4); // Default brush thickness
  const [tool, setTool] = useState('pen'); // 'pen' or 'eraser'
  const [isDrawing, setIsDrawing] = useState(false);

  // Refs for tracking drawing coordinates
  const prevCoord = useRef(null);
  const peerDrawPaths = useRef({}); // { userId: { x, y } }

  // Canvas dimensions buffer (fixed to ensure absolute coordinates scale identically)
  const CANVAS_WIDTH = 1000;
  const CANVAS_HEIGHT = 600;

  // Custom swatches
  const colors = [
    '#ffffff', // White
    '#8b5cf6', // Neon violet
    '#06b6d4', // Neon cyan
    '#f43f5e', // Neon rose
    '#eab308', // Neon yellow
    '#10b981'  // Emerald green
  ];

  // Brush thickness options
  const sizes = [2, 4, 8, 16, 32];

  // Helper: Get coordinate position relative to fixed buffer
  const getCoordinates = (e) => {
    if (!canvasRef.current) return null;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    let clientX, clientY;
    if (e.touches && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    // Scale based on canvas buffer vs bounding rectangle
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  };

  // Helper: Draw line segment
  const drawSegment = (x1, y1, x2, y2, strokeColor, strokeSize, strokeTool) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);

    if (strokeTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = strokeSize * 2.5; // Eraser slightly thicker
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeSize;
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  // Helper: Clear local canvas
  const clearBoardLocally = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  // Local draw action handlers
  const startDrawing = (e) => {
    e.preventDefault();
    const coords = getCoordinates(e);
    if (!coords) return;

    setIsDrawing(true);
    prevCoord.current = coords;

    // Draw single point locally
    drawSegment(coords.x, coords.y, coords.x, coords.y, color, size, tool);

    if (socket) {
      socket.emit('draw-start', {
        roomId,
        x: coords.x,
        y: coords.y,
        color,
        size,
        tool
      });
    }
  };

  const draw = (e) => {
    if (!isDrawing || !prevCoord.current) return;
    e.preventDefault();

    const coords = getCoordinates(e);
    if (!coords) return;

    drawSegment(prevCoord.current.x, prevCoord.current.y, coords.x, coords.y, color, size, tool);

    if (socket) {
      socket.emit('draw-move', {
        roomId,
        x: coords.x,
        y: coords.y,
        color,
        size,
        tool
      });
    }

    prevCoord.current = coords;
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    prevCoord.current = null;

    if (socket) {
      socket.emit('draw-end', { roomId });
    }
  };

  // Local clear handler
  const handleClearBoard = () => {
    clearBoardLocally();
    if (socket) {
      socket.emit('clear-board', { roomId });
    }
  };

  // Setup Peer WebSocket drawing listeners
  useEffect(() => {
    if (!socket) return;

    const handlePeerDrawStart = ({ userId, x, y }) => {
      peerDrawPaths.current[userId] = { x, y };
    };

    const handlePeerDrawMove = ({ userId, x, y, color, size, tool }) => {
      const start = peerDrawPaths.current[userId];
      if (start) {
        drawSegment(start.x, start.y, x, y, color, size, tool);
        peerDrawPaths.current[userId] = { x, y };
      }
    };

    const handlePeerDrawEnd = ({ userId }) => {
      delete peerDrawPaths.current[userId];
    };

    const handlePeerClearBoard = () => {
      clearBoardLocally();
    };

    socket.on('draw-start', handlePeerDrawStart);
    socket.on('draw-move', handlePeerDrawMove);
    socket.on('draw-end', handlePeerDrawEnd);
    socket.on('clear-board', handlePeerClearBoard);

    return () => {
      socket.off('draw-start', handlePeerDrawStart);
      socket.off('draw-move', handlePeerDrawMove);
      socket.off('draw-end', handlePeerDrawEnd);
      socket.off('clear-board', handlePeerClearBoard);
    };
  }, [socket]);

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      width: '100%',
      gap: '16px'
    }}>
      {/* Top Toolbar panel */}
      <div className="glass-panel" style={{
        padding: '12px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        {/* Tool selectors */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setTool('pen')}
            className="btn"
            style={{
              padding: '8px 14px',
              fontSize: '0.85rem',
              background: tool === 'pen'
                ? 'linear-gradient(135deg, var(--accent-violet) 0%, #7c3aed 100%)'
                : 'rgba(255, 255, 255, 0.03)',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Pencil size={14} />
            Pen
          </button>
          <button
            onClick={() => setTool('eraser')}
            className="btn"
            style={{
              padding: '8px 14px',
              fontSize: '0.85rem',
              background: tool === 'eraser'
                ? 'linear-gradient(135deg, var(--accent-cyan) 0%, #0891b2 100%)'
                : 'rgba(255, 255, 255, 0.03)',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Eraser size={14} />
            Eraser
          </button>
        </div>

        {/* Color swatches (only enabled for pen tool) */}
        {tool === 'pen' && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginRight: '4px' }}>COLOR:</span>
            {colors.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: c,
                  border: color === c ? '2px solid white' : '1px solid rgba(255,255,255,0.2)',
                  cursor: 'pointer',
                  transform: color === c ? 'scale(1.2)' : 'none',
                  transition: 'var(--transition-fast)'
                }}
              />
            ))}
          </div>
        )}

        {/* Brush thickness selector */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginRight: '4px' }}>SIZE:</span>
          {sizes.map((s) => (
            <button
              key={s}
              onClick={() => setSize(s)}
              className="btn"
              style={{
                width: '28px',
                height: '28px',
                padding: 0,
                borderRadius: '6px',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: size === s
                  ? 'rgba(255,255,255,0.15)'
                  : 'rgba(255,255,255,0.02)',
                border: size === s ? '1px solid rgba(255,255,255,0.4)' : '1px solid var(--border-glass)',
                color: 'white'
              }}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Clear Canvas */}
        <button
          onClick={handleClearBoard}
          className="btn btn-danger"
          style={{
            padding: '8px 14px',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Trash2 size={14} />
          Clear Board
        </button>
      </div>

      {/* Canvas Drawing Area container */}
      <div style={{
        flex: 1,
        width: '100%',
        backgroundColor: '#0c0a18',
        borderRadius: '16px',
        border: '1px solid var(--border-glass)',
        overflow: 'hidden',
        position: 'relative'
      }}>
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            cursor: tool === 'eraser' ? 'cell' : 'crosshair',
            touchAction: 'none' // Prevent scrolling when drawing on touchscreen
          }}
        />
      </div>
    </div>
  );
};

export default Whiteboard;
