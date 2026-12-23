import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, X, AlertCircle } from 'lucide-react';
import apiClient from '@/lib/api';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import {
  getExplorerHuddleCard,
  type ExplorerHuddleCardDTO,
} from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { ExplorerHuddleCard } from './ExplorerHuddleCard';
import { HuddleOfferSheet } from './HuddleOfferSheet';

interface HuddleInviteModalProps {
  open: boolean;
  explorerId: string;
  sparkId?: string;
  sourceInteractionId?: string;
  onClose: () => void;
}

interface FounderSparkOption {
  id: string;
  title: string;
  domain: string;
}

export const HuddleInviteModal: React.FC<HuddleInviteModalProps> = ({
  open,
  explorerId,
  sparkId: initialSparkId,
  sourceInteractionId,
  onClose,
}) => {
  const navigate = useNavigate();
  const [card, setCard] = useState<ExplorerHuddleCardDTO | null>(null);
  const [sparks, setSparks] = useState<FounderSparkOption[]>([]);
  const [selectedSparkId, setSelectedSparkId] = useState<string>(initialSparkId || '');
  const [step, setStep] = useState<'card' | 'offer'>('card');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !isHuddlesEnabled()) return;
    setStep('card');
    setError(null);
    setLoading(true);

    const load = async () => {
      try {
        let activeSparkId = initialSparkId || '';
        if (!activeSparkId) {
          const dash = await apiClient.get<{ sparks?: FounderSparkOption[] }>('/api/dashboard/founder');
          const list = Array.isArray(dash?.sparks) ? dash.sparks : [];
          setSparks(list);
          if (list.length > 0) {
            activeSparkId = list[0].id;
            setSelectedSparkId(activeSparkId);
          }
        } else {
          setSelectedSparkId(activeSparkId);
        }

        const loadedCard = await getExplorerHuddleCard(
          explorerId,
          activeSparkId || undefined
        );
        setCard(loadedCard);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to load Explorer Huddle profile.');
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [open, explorerId, initialSparkId]);

  if (!open || !isHuddlesEnabled()) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-50 border border-slate-200 rounded-sm max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl relative">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-extrabold text-slate-950">
            {step === 'card' ? `Explorer Proof & ${HUDDLE_COPY.huddle}` : HUDDLE_COPY.inviteToHuddle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-sm text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
            <Loader2 className="w-6 h-6 animate-spin text-[#0E7C86]" />
            Loading {HUDDLE_COPY.huddle} profile...
          </div>
        )}

        {error && !loading && (
          <div className="p-4 rounded-sm bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && card && (
          <div className="space-y-4">
            {!initialSparkId && (
              <div className="p-3 bg-white border border-slate-200 rounded-sm space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Link this {HUDDLE_COPY.huddle} to one of your Sparks
                </label>
                {sparks.length > 0 ? (
                  <select
                    value={selectedSparkId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSparkId(nextId);
                      void getExplorerHuddleCard(explorerId, nextId)
                        .then(setCard)
                        .catch(() => {});
                    }}
                    className="w-full px-3 py-2 text-xs rounded-sm border border-slate-200 bg-white"
                  >
                    {sparks.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.title} ({sp.domain})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-amber-700">
                    You need to post at least one Spark before sending a {HUDDLE_COPY.huddle} invite.
                  </p>
                )}
              </div>
            )}

            {step === 'card' ? (
              <ExplorerHuddleCard
                card={card}
                onInvite={
                  (card.paidHuddles || card.freeHuddles) && selectedSparkId
                    ? () => setStep('offer')
                    : undefined
                }
              />
            ) : selectedSparkId ? (
              <HuddleOfferSheet
                explorerId={explorerId}
                sparkId={selectedSparkId}
                sourceInteractionId={sourceInteractionId}
                card={card}
                onCancel={() => setStep('card')}
                onSuccess={({ huddle }) => {
                  onClose();
                  navigate(`/huddles/${huddle.id}`);
                }}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
};
