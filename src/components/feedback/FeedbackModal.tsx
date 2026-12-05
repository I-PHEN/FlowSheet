'use client';

import { useState } from 'react';
import { Check, MessageSquare, Send, Star, X } from 'lucide-react';
import { C } from '@/lib/design/tokens';

const WHATSAPP_PHONE = '233242679643'; // Michael's WhatsApp (+233 24 267 9643)

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work 🛠️',
  2: 'A bit laggy 🐢',
  3: 'Good start 👍',
  4: 'Really cool 🔥',
  5: 'Mind-blowing! 🚀',
};

const PERFORMANCE_OPTIONS = [
  'Super smooth ⚡',
  'A bit laggy 🐢',
  'Controls were tricky 🕹️',
] as const;

export interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipmentTag?: string;
}

export function FeedbackModal({ isOpen, onClose, equipmentTag = 'T-101' }: FeedbackModalProps) {
  if (!isOpen) return null;
  return <FeedbackDialogContent onClose={onClose} equipmentTag={equipmentTag} />;
}

function FeedbackDialogContent({ onClose, equipmentTag }: { onClose: () => void; equipmentTag: string }) {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [performance, setPerformance] = useState<string>('Super smooth ⚡');
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [submitted, setSubmitted] = useState<boolean>(false);

  const currentRating = hoverRating ?? rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Detect device type
    const isMobile =
      typeof window !== 'undefined' &&
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const deviceType = isMobile ? 'Mobile' : 'Desktop/Laptop';

    // Build friendly WhatsApp message
    const lines = [
      `Hey Michael! Here's my quick feedback on ProcessX (${equipmentTag}) 🧪:`,
      '',
      `⭐ Rating: ${rating}/5 — ${RATING_LABELS[rating] ?? ''}`,
      `⚡ Performance: ${performance}`,
    ];

    if (feedbackText.trim()) {
      lines.push(`💭 Thoughts: ${feedbackText.trim()}`);
    }

    lines.push(`📱 Device: ${deviceType}`);

    const message = lines.join('\n');
    const waUrl = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;

    // Set submitted state and open WhatsApp in new tab
    setSubmitted(true);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('processx_feedback_dismissed', '1');
      } catch {
        // ignore restricted storage
      }
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }

    // Auto close after 2.5 seconds
    setTimeout(() => {
      onClose();
    }, 2200);
  };

  const handleDismiss = () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('processx_feedback_dismissed', '1');
      } catch {
        // ignore restricted storage
      }
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-dialog-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={handleDismiss}
        aria-hidden="true"
      />

      {/* Modal Card */}
      <div
        className="glass-strong relative z-10 w-full max-w-[440px] overflow-hidden rounded-[24px] border p-6 shadow-2xl transition-all sm:p-7"
        style={{
          borderColor: C.glassBorder,
          backgroundColor: C.paperA95,
          color: C.textPrimary,
        }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close feedback"
          className="focus-ring hover-band absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors"
          style={{ borderColor: C.glassBorder, color: C.textMuted }}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {submitted ? (
          /* Thank You State */
          <div className="flex flex-col items-center py-6 text-center">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-full"
              style={{ backgroundColor: 'rgba(37, 211, 102, 0.15)', color: '#25D366' }}
            >
              <Check className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 id="feedback-dialog-title" className="mt-4 text-xl font-bold">
              Thanks so much!
            </h3>
            <p className="mt-1.5 text-sm" style={{ color: C.textSecondary }}>
              Opening WhatsApp to send your feedback directly to Michael...
            </p>
          </div>
        ) : (
          /* Feedback Form */
          <form onSubmit={handleSubmit} className="flex flex-col">
            {/* Header */}
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.12em]"
                style={{
                  backgroundColor: C.chipBg,
                  color: C.chipText,
                  borderColor: C.chipBorder,
                }}
              >
                <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                QUICK FEEDBACK · 30 SEC
              </span>
            </div>

            <h3 id="feedback-dialog-title" className="mt-2 text-xl font-bold tracking-tight">
              How’s your experience?
            </h3>
            <p className="mt-1 text-xs" style={{ color: C.textSecondary }}>
              Help shape ProcessX. Your thoughts go directly to my WhatsApp.
            </p>

            {/* Question 1: Star Rating */}
            <div className="mt-5 flex flex-col items-center rounded-[18px] border p-4" style={{ borderColor: C.glassBorder, backgroundColor: C.bgElevated }}>
              <span className="font-mono text-[10px] font-bold tracking-[0.14em]" style={{ color: C.textMuted }}>
                RATE THIS LAB
              </span>

              <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label="Rating from 1 to 5 stars">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(null)}
                    aria-label={`${star} star`}
                    className="focus-ring p-1 transition-transform hover:scale-115"
                  >
                    <Star
                      className="h-7 w-7 transition-colors"
                      fill={star <= currentRating ? '#F59E0B' : 'transparent'}
                      stroke={star <= currentRating ? '#F59E0B' : C.textMuted}
                      strokeWidth={1.75}
                    />
                  </button>
                ))}
              </div>

              <span className="mt-2 font-mono text-xs font-bold" style={{ color: C.accentPrimary }}>
                {RATING_LABELS[currentRating]}
              </span>
            </div>

            {/* Question 2: Performance Chip Check */}
            <div className="mt-4">
              <label className="block text-xs font-semibold" style={{ color: C.textSecondary }}>
                Did the 3D run smoothly on your device?
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PERFORMANCE_OPTIONS.map((opt) => {
                  const selected = performance === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPerformance(opt)}
                      className="focus-ring rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                      style={{
                        borderColor: selected ? C.accentPrimary : C.glassBorder,
                        backgroundColor: selected ? C.accentPrimary : C.bgElevated,
                        color: selected ? C.onAccentPrimary : C.textSecondary,
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Question 3: Open Thought / Feature Wish (Max 1-2 questions) */}
            <div className="mt-4">
              <label htmlFor="feedback-comment" className="block text-xs font-semibold" style={{ color: C.textSecondary }}>
                What did you love, or what should we add next?
              </label>
              <textarea
                id="feedback-comment"
                rows={2}
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="e.g. loved the teardown! Add heat exchangers or clearer tray numbers..."
                className="focus-ring mt-1.5 w-full resize-none rounded-[14px] border p-2.5 text-xs outline-none transition-colors"
                style={{
                  borderColor: C.glassBorder,
                  backgroundColor: C.bgElevated,
                  color: C.textPrimary,
                }}
              />
            </div>

            {/* Submit Action */}
            <div className="mt-5 flex items-center gap-2">
              <button
                type="submit"
                className="focus-ring hover-band flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold shadow-md transition-all active:scale-[0.98]"
                style={{
                  backgroundColor: '#25D366', // WhatsApp Green
                  color: '#FFFFFF',
                }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Send via WhatsApp
              </button>

              <button
                type="button"
                onClick={handleDismiss}
                className="focus-ring hover-band rounded-full border px-4 py-2.5 text-xs font-medium transition-colors"
                style={{ borderColor: C.glassBorder, color: C.textSecondary }}
              >
                Maybe later
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
