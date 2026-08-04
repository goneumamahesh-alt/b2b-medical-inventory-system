import React from 'react';
import { CheckCircle, AlertTriangle, AlertOctagon, Info } from 'lucide-react';

export default function Toast({ message, type }) {
  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle size={18} color="var(--accent-success)" />;
      case 'warning':
        return <AlertTriangle size={18} color="var(--accent-warning)" />;
      case 'danger':
        return <AlertOctagon size={18} color="var(--accent-danger)" />;
      case 'info':
      default:
        return <Info size={18} color="var(--accent-info)" />;
    }
  };

  const getClassName = () => {
    switch (type) {
      case 'success':
        return 'toast toast-success';
      case 'warning':
        return 'toast toast-warning';
      case 'danger':
        return 'toast toast-danger';
      case 'info':
      default:
        return 'toast toast-info';
    }
  };

  return (
    <div className={getClassName()}>
      {getIcon()}
      <span style={{ fontSize: '13px', fontWeight: '500' }}>{message}</span>
    </div>
  );
}
