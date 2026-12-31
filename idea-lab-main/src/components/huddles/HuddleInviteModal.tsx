import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import apiClient from '@/lib/api';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import {
  getExplorerHuddleCard,
  type ExplorerHuddleCardDTO,
} from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { ExplorerHuddleCard } from './ExplorerHuddleCard';
import { HuddleOfferSheet } from './HuddleOfferSheet';
import { ErrorLine, FieldLabel, selectClass } from './parts';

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
        setError(err instanceof Error ? err.message : 'Could not open this. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [open, explorerId, initialSparkId]);

  if (!open || !isHuddlesEnabled()) return null;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogTitle className="pr-12 text-xl font-bold">{HUDDLE_COPY.inviteToHuddle}</DialogTitle>

        {loading && (
          <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading
          </p>
        )}

        {error && !loading && <ErrorLine>{error}</ErrorLine>}

        {!loading && !error && card && (
          <div className="space-y-5">
            {!initialSparkId &&
              (sparks.length > 0 ? (
                <div>
                  <FieldLabel htmlFor="huddle-spark">Which Spark is this about?</FieldLabel>
                  <select
                    id="huddle-spark"
                    value={selectedSparkId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSparkId(nextId);
                      void getExplorerHuddleCard(explorerId, nextId)
                        .then(setCard)
                        .catch(() => {});
                    }}
                    className={selectClass}
                  >
                    {sparks.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="rounded-2xl border border-brand bg-brand-soft/40 p-4 text-base">Post a Spark first. Every {HUDDLE_COPY.huddle} is about one of your Sparks.</p>
              ))}

            {step === 'card' && !card.paidHuddles && !card.freeHuddles && (
              <p role="status" className="rounded-2xl bg-muted p-4 text-base">
                This Explorer is not taking {HUDDLE_COPY.huddles} right now. You can still reply to their response.
              </p>
            )}

            {step === 'card' ? (
              <ExplorerHuddleCard
                card={card}
                onInvite={(card.paidHuddles || card.freeHuddles) && selectedSparkId ? () => setStep('offer') : undefined}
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
      </DialogContent>
    </Dialog>
  );
};
