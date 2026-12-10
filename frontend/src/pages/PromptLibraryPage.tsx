import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  ListChecks,
  HelpCircle,
  Scale,
  Clock,
  PhoneCall,
  BookOpen,
  ArrowRight,
  Search
} from "lucide-react";

interface PromptLibraryPageProps {
  onSelectPrompt: (queryText: string) => void;
}

export const PromptLibraryPage: React.FC<PromptLibraryPageProps> = ({ onSelectPrompt }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const categories = ["All", "Executive", "Tasks", "Extraction", "Analysis", "Schedules"];

  const prompts = [
    {
      id: "summarize",
      title: "Executive document summary",
      category: "Executive",
      icon: FileText,
      description: "Produce a structured summary covering core findings, key takeaways, and main objectives.",
      prompt: "Summarize this document and present a comprehensive executive summary."
    },
    {
      id: "action-items",
      title: "Action items and owners",
      category: "Tasks",
      icon: ListChecks,
      description: "Identify deliverables, next steps, assigned owners, and operational follow-ups.",
      prompt: "Extract all key action items, tasks, next steps, and deliverables mentioned in this document."
    },
    {
      id: "explain-jargon",
      title: "Plain-language glossary",
      category: "Extraction",
      icon: BookOpen,
      description: "Detect technical terms and acronyms and explain them in straightforward language.",
      prompt: "Identify complex technical terms or acronyms in this document and explain them in plain language."
    },
    {
      id: "generate-faq",
      title: "Structured FAQ",
      category: "Extraction",
      icon: HelpCircle,
      description: "Construct five frequently asked questions answered directly from document text.",
      prompt: "Generate a structured FAQ list of the top 5 questions answered in this document with concise verified answers."
    },
    {
      id: "compare-docs",
      title: "Cross-document comparison",
      category: "Analysis",
      icon: Scale,
      description: "Contrast agreements, specifications, overlaps, and conflicting statements across files.",
      prompt: "Perform a comparative analysis contrasting key differences, overlaps, and points across the documents."
    },
    {
      id: "find-deadlines",
      title: "Milestones and deadlines",
      category: "Schedules",
      icon: Clock,
      description: "Locate contractual deadlines, submission dates, and schedule commitments.",
      prompt: "Extract all dates, operational deadlines, milestones, and schedule commitments found in this document."
    },
    {
      id: "extract-contacts",
      title: "Contacts and directory",
      category: "Extraction",
      icon: PhoneCall,
      description: "List email addresses, phone numbers, office locations, and named contacts.",
      prompt: "Parse and list all contact details, email addresses, phone numbers, and names mentioned in the document."
    }
  ];

  const filteredPrompts = prompts.filter((p) => {
    const matchesCategory = selectedCategory === "All" || p.category === selectedCategory;
    const matchesSearch =
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6 max-w-7xl mx-auto p-6 font-sans text-ink"
    >
      {/* Page Header */}
      <div className="pb-6 border-b border-hairline space-y-1">
        <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-tight">
          Analysis views
        </h1>
        <p className="text-sm text-ink-secondary">
          Select a preset workflow to run a citation-backed query across your indexed documents
        </p>
      </div>

      {/* Category Filter & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors duration-150 shrink-0 ${
                selectedCategory === cat
                  ? "bg-accent text-accent-fg"
                  : "bg-surface text-ink-secondary hover:text-ink border border-hairline"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 bg-surface border border-hairline focus:border-accent text-sm rounded-lg pl-9 pr-3 text-ink placeholder-ink-muted focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Prompt Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredPrompts.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.id}
              onClick={() => onSelectPrompt(p.prompt)}
              className="p-5 rounded-xl bg-surface border border-hairline hover:border-[var(--border-strong)] hover:bg-raised/30 shadow-[var(--shadow-card)] cursor-pointer flex flex-col justify-between gap-5 transition-[background-color,border-color] duration-150 ease-editorial group"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-raised border border-hairline flex items-center justify-center text-ink-secondary">
                    <Icon className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <span className="px-2 py-0.5 text-xs font-medium rounded-md bg-raised border border-hairline text-ink-muted">
                    {p.category}
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="text-base font-medium text-ink">
                    {p.title}
                  </h2>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    {p.description}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-hairline flex items-center justify-between text-xs">
                <span className="text-ink-muted">Run in chat console</span>
                <span className="font-medium text-accent-ink flex items-center gap-1 group-hover:translate-x-0.5 transition-transform duration-150">
                  <span>Run view</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};
