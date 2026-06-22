import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import { ArrowRight, MessageSquare, Compass, Terminal, Shield } from 'lucide-react';

const Dashboard = () => {
  const [roomId, setRoomId] = useState('');
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleJoinRoom = (e) => {
    e.preventDefault();
    if (!roomId.trim()) return;
    navigate(`/room/${encodeURIComponent(roomId.trim())}`);
  };

  const joinPopularRoom = (roomName) => {
    navigate(`/room/${encodeURIComponent(roomName)}`);
  };

  return (
    <div style={{
      minHeight: '100vh',
      padding: '20px 24px 40px 24px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      width: '100%'
    }}>
      <div style={{ width: '100%', maxWidth: '900px' }}>
        <Navbar />
      </div>

      {/* Main Content */}
      <div style={{
        width: '100%',
        maxWidth: '900px',
        display: 'grid',
        gridTemplateColumns: '1fr',
        gap: '30px'
      }} className="animate-fade-in">
        
        {/* Row 1: Join / Create custom room card */}
        <div className="glass-card" style={{ padding: '40px' }}>
          <h2 style={{ fontSize: '1.8rem', marginBottom: '8px' }}>Join or Create Room</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '28px', fontSize: '0.95rem' }}>
            Enter a room identifier code to join an existing session or start a new channels instantly.
          </p>

          <form onSubmit={handleJoinRoom} style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '260px' }} className="input-container">
              <MessageSquare className="input-icon" />
              <input
                type="text"
                className="form-input"
                placeholder="e.g. general-chat, developers-lounge"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                style={{ paddingLeft: '44px' }}
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ padding: '12px 28px' }}>
              Enter Room
              <ArrowRight size={18} />
            </button>
          </form>
        </div>

        {/* Row 2: Popular rooms */}
        <div>
          <h3 style={{ fontSize: '1.25rem', marginBottom: '16px', fontFamily: 'Outfit, sans-serif' }}>
            Recommended Channels
          </h3>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '20px'
          }}>
            {/* Card 1 */}
            <div
              className="glass-card"
              onClick={() => joinPopularRoom('General Lobby')}
              style={{ padding: '24px', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <div style={{
                  background: 'rgba(139, 92, 246, 0.1)',
                  color: 'var(--accent-violet)',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid rgba(139, 92, 246, 0.2)'
                }}>
                  <Compass size={24} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.1rem', marginBottom: '4px' }}>General Lobby</h4>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Standard discussion and hangout channel.
                  </p>
                </div>
              </div>
            </div>

            {/* Card 2 */}
            <div
              className="glass-card"
              onClick={() => joinPopularRoom('Developers Space')}
              style={{ padding: '24px', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <div style={{
                  background: 'rgba(6, 182, 212, 0.1)',
                  color: 'var(--accent-cyan)',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid rgba(6, 182, 212, 0.2)'
                }}>
                  <Terminal size={24} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.1rem', marginBottom: '4px' }}>Developers Space</h4>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Code discussions and project debugging.
                  </p>
                </div>
              </div>
            </div>

            {/* Card 3 */}
            <div
              className="glass-card"
              onClick={() => joinPopularRoom('Tech & Design')}
              style={{ padding: '24px', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <div style={{
                  background: 'rgba(244, 63, 94, 0.1)',
                  color: 'var(--accent-rose)',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid rgba(244, 63, 94, 0.2)'
                }}>
                  <Shield size={24} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.1rem', marginBottom: '4px' }}>Tech & Design</h4>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Explore novel UX designs and AI stacks.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
