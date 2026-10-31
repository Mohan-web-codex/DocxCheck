import React from 'react';
import { FileText, ShieldAlert, TrendingUp, ArrowRight } from 'lucide-react';

export interface DemoDoc {
  id: string;
  title: string;
  category: string;
  pages: number;
  description: string;
  url: string;
  icon: React.ReactNode;
}

export const DEMO_DOCUMENTS: DemoDoc[] = [
  {
    id: 'demo-legal',
    title: 'Mutual Non-Disclosure Agreement (NDA)',
    category: 'Legal Contract',
    pages: 3,
    description: '3-page bilateral standard NDA covering confidentiality, IP retention, and governing laws.',
    url: '/demo/mutual-nda-sample.pdf',
    icon: <ShieldAlert className="w-5 h-5 text-indigo-500" />,
  },
  {
    id: 'demo-academic',
    title: 'Quantum Computing Research Abstract',
    category: 'Academic Research',
    pages: 4,
    description: '4-page peer-reviewed article on quantum decoherence benchmarks and qubit topologies.',
    url: '/demo/quantum-research-sample.pdf',
    icon: <FileText className="w-5 h-5 text-blue-500" />,
  },
  {
    id: 'demo-financial',
    title: 'Q3 Enterprise Financial Summary',
    category: 'Corporate Finance',
    pages: 5,
    description: '5-page audit of EBITDA metrics, cash flows, and cross-border currency exposure.',
    url: '/demo/financial-summary-sample.pdf',
    icon: <TrendingUp className="w-5 h-5 text-emerald-500" />,
  },
];

interface DemoDocCardsProps {
  onSelectDemo: (doc: DemoDoc) => void;
}

export const DemoDocCards: React.FC<DemoDocCardsProps> = ({ onSelectDemo }) => {
  return (
    <div className="w-full max-w-4xl mx-auto pt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-text-main uppercase tracking-wider">
            Bypass Manual Upload with Verified Demo Sets
          </h3>
          <p className="text-xs text-text-muted">
            All samples pre-verified under the strict 5-page ceiling for instant testing.
          </p>
        </div>
        <span className="text-[11px] px-2.5 py-1 bg-surface-subtle text-text-muted rounded-full font-mono font-medium border border-border-default">
          Zero Auth Required
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEMO_DOCUMENTS.map((doc) => (
          <div
            key={doc.id}
            onClick={() => onSelectDemo(doc)}
            className="group relative p-4 bg-surface border border-border-default hover:border-primary/50 hover:shadow-md rounded-lg cursor-pointer transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="p-2 bg-surface-subtle rounded-md group-hover:bg-primary-soft transition-colors">
                  {doc.icon}
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 bg-surface-subtle text-text-muted rounded border border-border-subtle">
                  {doc.pages} pages
                </span>
              </div>
              <h4 className="text-xs font-semibold text-text-main group-hover:text-primary transition-colors">
                {doc.title}
              </h4>
              <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                {doc.description}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-border-subtle flex items-center justify-between text-xs font-medium text-primary">
              <span>Try Demo Document</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

