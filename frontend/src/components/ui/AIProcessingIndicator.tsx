import React, { useEffect, useState } from "react";
import { Check, FileText, Database, Search, Sparkles, Layers } from "lucide-react";

interface AIProcessingIndicatorProps {
  currentStepIndex?: number;
  label?: string;
}

const STEPS = [
  { label: "Reading document index", icon: FileText },
  { label: "Matching vector passages", icon: Database },
  { label: "Ranking source excerpts", icon: Search },
  { label: "Verifying page citations", icon: Layers },
  { label: "Writing grounded response", icon: Sparkles }
];

export const AIProcessingIndicator: React.FC<AIProcessingIndicatorProps> = ({ label }) => {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev < STEPS.length - 1 ? prev + 1 : prev));
    }, 1100);
    return () => clearInterval(timer);
  }, []);

  const StepIcon = STEPS[activeStep].icon;

  return (
    <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface border border-hairline max-w-md">
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-raised border border-hairline text-accent-ink shrink-0">
          <StepIcon className="w-4 h-4" strokeWidth={1.5} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-ink-muted">
            {label || "Processing query"}
          </p>
          <p className="text-sm font-medium text-ink truncate">
            {STEPS[activeStep].label}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {STEPS.map((step, idx) => {
          const isDone = idx < activeStep;
          const isActive = idx === activeStep;
          return (
            <div
              key={step.label}
              className="h-1 rounded-full bg-raised overflow-hidden"
              title={step.label}
            >
              <div
                className={`h-full rounded-full transition-[width,background-color] duration-300 ease-editorial ${
                  isDone
                    ? "w-full bg-[var(--positive)]"
                    : isActive
                      ? "w-3/4 bg-accent"
                      : "w-0 bg-transparent"
                }`}
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted tabular-nums">
        <span>Step {activeStep + 1} of {STEPS.length}</span>
        {activeStep > 0 && (
          <span className="inline-flex items-center gap-1 text-[var(--positive)]">
            <Check className="w-3 h-3" strokeWidth={1.75} />
            Retrieved
          </span>
        )}
      </div>
    </div>
  );
};
