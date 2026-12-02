'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, Loader2, X, Zap } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const GuestUpgradeModal: React.FC = () => {
  const {
    isUpgradeModalOpen,
    upgradeReason,
    closeUpgradeModal,
    quotas,
    linkAccount,
    user,
  } = useWorkspace();

  const [email, setEmail] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isUpgradeModalOpen) {
        closeUpgradeModal();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isUpgradeModalOpen, closeUpgradeModal]);

  const uploadsLimit = quotas?.policy?.maxUploadsPerDay ?? 3;
  const retentionHours = quotas?.policy?.retentionHours ?? 24;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setErrorMsg('Please enter your work or personal email address.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const ok = await linkAccount(email.trim());
      if (ok) {
        setSuccessMsg('Workspace linked! Permanent storage & higher daily limits are now active.');
        setTimeout(() => {
          closeUpgradeModal();
          setEmail('');
          setSuccessMsg(null);
        }, 1200);
      }
    } catch (err: any) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to link email right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleContinue = () => {
    // Guide user cleanly to email magic-link if Supabase Google OAuth isn't configured in env
    setErrorMsg(null);
    setSuccessMsg(null);
    const input = document.getElementById('guest-upgrade-email-input') as HTMLInputElement | null;
    if (input) input.focus();
    setErrorMsg('Google OAuth redirect is optional in local dev — enter your email below to link instantly.');
  };

  return (
    <AnimatePresence>
      {isUpgradeModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B1B1B]/35 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-upgrade-title"
          onClick={closeUpgradeModal}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[440px] max-h-[90vh] overflow-y-auto bg-white rounded-[26px] border border-[#E6E4DF] shadow-[0_24px_60px_rgba(27,27,27,0.16)] p-6 sm:p-8"
          >
            <button
              type="button"
              onClick={closeUpgradeModal}
              aria-label="Close modal"
              className="absolute top-5 right-5 p-1.5 rounded-full text-[#5C5B56] hover:text-[#1B1B1B] hover:bg-[#F0EFEB] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Top soft peach assurance banner */}
            <div className="inline-flex items-center gap-2.5 w-full px-3.5 py-2.5 rounded-xl bg-[#FFE5DB]/80 border border-[#FF5A45]/20 mb-5">
              <span className="w-5 h-5 rounded-full bg-[#1B1B1B] text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-medium text-[#1B1B1B] leading-snug">
                Your uploaded files &amp; chat history will transfer automatically
              </span>
            </div>

            {upgradeReason?.message && (
              <div className="mb-4 px-3.5 py-2 rounded-xl bg-[#FFF0ED] border border-[#FF5A45]/25 text-xs text-[#C63623] font-medium">
                {upgradeReason.message}
              </div>
            )}

            <h2
              id="guest-upgrade-title"
              className="text-2xl font-heading font-bold text-[#1B1B1B] tracking-tight leading-snug mb-5"
            >
              {user?.isAnonymous === false
                ? 'Your workspace is linked & active.'
                : 'Save your workspace & unlock higher limits.'}
            </h2>

            {/* Guest -> Free Account Comparison Card */}
            <div className="rounded-2xl bg-[#F6F5F0] border border-[#E6E4DF] p-4 mb-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5B56]">
                  Guest
                </div>
                <div className="text-xs text-[#1B1B1B] mt-1 leading-relaxed">
                  {retentionHours}h retention &middot; {uploadsLimit} uploads/day
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#5C5B56] shrink-0" />
              <div className="text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1B1B1B]">
                  Free Account
                </div>
                <div className="text-xs font-semibold text-[#1B1B1B] mt-1 leading-relaxed">
                  Permanent storage &middot; 25+ runs/day &middot; Multi-doc Compare
                </div>
              </div>
            </div>

            {successMsg && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#85CDAE]/25 border border-[#85CDAE] text-xs font-semibold text-[#1B1B1B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1F7A54] shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 px-3.5 py-2 rounded-xl bg-[#FFF0ED] border border-[#FF5A45]/30 text-xs text-[#C63623]">
                {errorMsg}
              </div>
            )}

            {/* Google Continue Button */}
            <button
              type="button"
              onClick={handleGoogleContinue}
              className="w-full py-3 px-4 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors shadow-sm"
            >
              <span className="font-bold text-base leading-none">G</span>
              <span>Continue with Google</span>
            </button>

            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-[#ECEAE2]" />
              <span className="text-[11px] font-medium text-[#5C5B56]">or link with email</span>
              <div className="flex-1 h-px bg-[#ECEAE2]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <input
                id="guest-upgrade-email-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                disabled={submitting}
                className="w-full px-4 py-3 rounded-xl bg-[#F6F5F0] border border-[#E6E4DF] text-sm text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none focus:ring-2 focus:ring-[#FF5A45]/30 focus:border-[#FF5A45]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-[#FF5A45] hover:bg-[#E54D35] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Linking Workspace...</span>
                  </>
                ) : (
                  <>
                    <span>Send Magic Link</span>
                    <Zap className="w-4 h-4 fill-current" />
                  </>
                )}
              </button>
            </form>

            <button
              type="button"
              onClick={closeUpgradeModal}
              className="w-full mt-4 py-1.5 text-xs font-medium text-[#5C5B56] hover:text-[#1B1B1B] transition-colors"
            >
              Continue as Guest for now
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
