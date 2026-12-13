import React from 'react';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
}

const BOT_URL = 'https://t.me/texnikum4_davomat_bot';

export const PremiumModal: React.FC<PremiumModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', color: '#111', borderRadius: 16, padding: 24, maxWidth: 360, width: '100%', textAlign: 'center' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Premium obuna</h2>
        <p style={{ marginBottom: 20 }}>To'lov Telegram botimiz orqali qilinadi.</p>
        <a href={BOT_URL} target="_blank" rel="noopener noreferrer" style={{ display: 'block', background: '#229ED9', color: '#fff', borderRadius: 10, padding: 12, fontWeight: 600, textDecoration: 'none' }}>
          Telegram botga o'tish
        </a>
        <button type="button" onClick={onClose} style={{ marginTop: 12, width: '100%', padding: 10 }}>
          Yopish
        </button>
      </div>
    </div>
  );
};
