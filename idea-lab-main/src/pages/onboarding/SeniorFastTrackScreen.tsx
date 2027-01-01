import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, TrendingUp } from 'lucide-react';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';

export interface SeniorFastTrackScreenProps {
  domain?: string;
  yearsOfExperience?: number;
  jobTitle?: string;
}

export const SeniorFastTrackScreen: React.FC<SeniorFastTrackScreenProps> = ({
  domain = 'B2B SaaS',
  yearsOfExperience = 7,
  jobTitle = 'Senior Product Manager',
}) => {
  const navigate = useNavigate();

  const handleStartSeniorVerification = () => {
    navigate('/explorer/senior-fast-track/verify');
  };

  const handleStartAsRising = () => {
    navigate('/explorer/onboarding?tier=rising');
  };

  return (
    <div className="min-h-screen bg-background text-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 relative overflow-hidden">
      <div className="relative z-10 max-w-xl w-full bg-white border border-border rounded-sm p-6 sm:p-8 shadow-md space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-2">
            <PioneerGradeBadge grade="PRO" size="lg" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight">
            You qualify for Pro grade from day one
          </h1>
          <p className="text-slate-600 text-sm font-medium">
            Based on your verified LinkedIn background of {yearsOfExperience}+ years as a {jobTitle} in {domain}.
          </p>
        </div>

        <div className="bg-slate-50 border border-border rounded-sm p-4 text-center space-y-1">
          <div className="text-xs uppercase tracking-wider text-slate-500 font-bold">Pro Grade Fee Range</div>
          <div className="text-2xl font-extrabold text-link">
            ₹800–₹3,000 <span className="text-sm font-normal text-slate-600">per interaction</span>
          </div>
          <p className="text-xs text-slate-600 pt-1">
            Interact with startup founders at ₹800–₹3,000 per interaction
          </p>
        </div>

        <div className="bg-tint border border-border rounded-sm p-4 text-slate-700 text-sm leading-relaxed">
          <div className="flex items-start gap-2.5">
            <TrendingUp className="w-4 h-4 text-link flex-shrink-0 mt-0.5" />
            <p>
              Pro grade starts at ₹800/interaction. As you complete more interactions and reach Master or Elite grade, your fee ceiling rises to ₹6,000 and ₹10,000. Your Pioneer profile is permanent — it builds over time.
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <button
            type="button"
            onClick={handleStartSeniorVerification}
            className="w-full py-3.5 px-6 rounded-full font-extrabold text-slate-950 bg-brand hover:bg-brand-hover transition-all text-base flex items-center justify-center gap-2 shadow-sm"
          >
            Start Senior Verification <ArrowRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleStartAsRising}
            className="w-full py-3.5 px-6 rounded-sm font-bold text-slate-800 border border-border hover:bg-muted transition-all text-base flex items-center justify-center bg-white"
            style={{ fontSize: '15px' }}
          >
            Start as Rising instead
          </button>
        </div>
      </div>
    </div>
  );
};

export default SeniorFastTrackScreen;
