import React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut, MessageSquare } from 'lucide-react';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!user) return null;

  return (
    <nav className="glass-panel" style={{
      width: '100%',
      padding: '12px 24px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: '12px',
      marginBottom: '20px',
      zIndex: 100,
      position: 'relative'
    }}>
      <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', color: 'inherit' }}>
        <div style={{
          background: 'linear-gradient(135deg, var(--accent-violet) 0%, var(--accent-cyan) 100%)',
          padding: '6px',
          borderRadius: '8px',
          display: 'flex'
        }}>
          <MessageSquare size={18} color="white" />
        </div>
        <span style={{ fontWeight: 800, fontFamily: 'Outfit, sans-serif', fontSize: '1.1rem', letterSpacing: '-0.02em' }}>SyncSphere</span>
      </Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Logged in as <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{user.name}</span>
        </span>
        <button
          onClick={handleLogout}
          className="btn btn-secondary"
          style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'flex', gap: '6px', alignItems: 'center' }}
        >
          <LogOut size={12} />
          Logout
        </button>
      </div>
    </nav>
  );
};

export default Navbar;
