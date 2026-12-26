import React, { useRef, useEffect } from 'react';
import { getSubjectColor } from './palette';

export default function Wallet({
  subjects,
  selectedSubject,
  currentSubjectName,
  isOpen,
  onToggleOpen,
  onSelectSubject,
}) {
  const stackRef = useRef(null);

  useEffect(() => {
    if (!stackRef.current) return;
    const activeCard = stackRef.current.querySelector('[aria-pressed="true"]');
    if (activeCard && typeof activeCard.scrollIntoView === 'function') {
      activeCard.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedSubject, isOpen]);

  return (
    <section
      className={`desk-wallet ${isOpen ? '' : 'closed'}`}
      aria-label="Subjects"
    >
      <div className="desk-wallet-stack" ref={stackRef}>
        {subjects.map((subj, idx) => {
          const isSelected = subj.id === selectedSubject;
          return (
            <button
              key={subj.id}
              type="button"
              className="desk-card"
              style={{ '--c': getSubjectColor(idx) }}
              aria-pressed={isSelected}
              title={subj.name}
              onClick={() => onSelectSubject(subj.id)}
            >
              <span className="desk-card-label">{subj.name}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="desk-pocket"
        aria-expanded={isOpen}
        aria-label={`Subjects wallet, currently ${currentSubjectName || 'none'}`}
        onClick={onToggleOpen}
      >
        <strong className="desk-pocket-title">{currentSubjectName || 'Select Subject'}</strong>
        <span className="desk-pocket-sub">Subjects</span>
      </button>
    </section>
  );
}
