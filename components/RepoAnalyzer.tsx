
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState } from 'react';
import { fetchRepoFileTree } from '../services/githubService';
import { generateRepoVisual, generateGameAssetSuggestions } from '../services/geminiService';
import { RepoFileTree, ViewMode, RepoHistoryItem, RepoVisualType, RepoVisualOrientation, GameAssetReport } from '../types';
import { AlertCircle, Loader2, Layers, Box, Download, Sparkles, Command, Palette, Globe, Clock, Maximize, KeyRound, Smartphone, Briefcase, ScreenShare, Layout, Gamepad2, ArrowRight, Wand2 } from 'lucide-react';
import { LoadingState } from './LoadingState';
import ImageViewer from './ImageViewer';

interface RepoAnalyzerProps {
  onNavigate: (mode: ViewMode, data?: any) => void;
  history: RepoHistoryItem[];
  onAddToHistory: (item: RepoHistoryItem) => void;
}

const VISUAL_STYLES = [
    "Modern Data Flow",
    "Hand-Drawn Blueprint",
    "Corporate Minimal",
    "Neon Cyberpunk",
    "Isometric 3D",
    "Retro Terminal",
    "Glossy Glassmorphism",
    "Skeuomorphic Glass",
    "Claymorphism",
    "Art Deco",
    "Bauhaus",
    "Japanese Zen",
    "Synthwave 80s",
    "Luxury Dark Gold",
    "Acid Techno",
    "Minimalist Flat",
    "Retro Pixel Art",
    "Geometric Abstract",
    "Paper Cutout",
    "High-Tech HUD",
    "Custom"
];

const ORIENTATIONS: {label: string, value: RepoVisualOrientation}[] = [
    { label: "1:1 Square", value: "1:1" },
    { label: "16:9 Landscape", value: "16:9" },
    { label: "9:16 Portrait", value: "9:16" }
];

const LANGUAGES = [
  { label: "English (US)", value: "English" },
  { label: "Arabic (Egypt)", value: "Arabic" },
  { label: "German (Germany)", value: "German" },
  { label: "Spanish (Mexico)", value: "Spanish" },
  { label: "French (France)", value: "French" },
  { label: "Hindi (India)", value: "Hindi" },
  { label: "Indonesian (Indonesia)", value: "Indonesian" },
  { label: "Italian (Italy)", value: "Italian" },
  { label: "Japanese (Japan)", value: "Japanese" },
  { label: "Korean (South Korea)", value: "Korean" },
  { label: "Portuguese (Brazil)", value: "Portuguese" },
  { label: "Russian (Russia)", value: "Russian" },
  { label: "Ukrainian (Ukraine)", value: "Ukrainian" },
  { label: "Vietnamese (Vietnam)", value: "Vietnamese" },
  { label: "Chinese (China)", value: "Chinese" },
];

const RepoAnalyzer: React.FC<RepoAnalyzerProps> = ({ onNavigate, history, onAddToHistory }) => {
  const [repoInput, setRepoInput] = useState('');
  const [selectedStyle, setSelectedStyle] = useState(VISUAL_STYLES[0]);
  const [selectedLanguage, setSelectedLanguage] = useState(LANGUAGES[0].value);
  const [selectedOrientation, setSelectedOrientation] = useState<RepoVisualOrientation>('16:9');
  const [customStyle, setCustomStyle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingStage, setLoadingStage] = useState<string>('');
  
  // Visual States
  const [portfolioData, setPortfolioData] = useState<string | null>(null);
  const [flowData, setFlowData] = useState<string | null>(null);
  const [holographicData, setHolographicData] = useState<string | null>(null);
  const [iconData, setIconData] = useState<string | null>(null);

  // New state for game asset suggestions
  const [gameReport, setGameReport] = useState<GameAssetReport | null>(null);

  // Loading Specific States
  const [generatingTypes, setGeneratingTypes] = useState<Record<string, boolean>>({});
  
  const [currentFileTree, setCurrentFileTree] = useState<RepoFileTree[] | null>(null);
  const [currentRepoName, setCurrentRepoName] = useState<string>('');
  
  // Viewer State
  const [fullScreenImage, setFullScreenImage] = useState<{src: string, alt: string} | null>(null);

  const parseRepoInput = (input: string): { owner: string, repo: string } | null => {
    const cleanInput = input.trim().replace(/\/$/, '');
    try {
      const url = new URL(cleanInput);
      if (url.hostname === 'github.com') {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) return { owner: parts[0], repo: parts[1] };
      }
    } catch (e) { }
    const parts = cleanInput.split('/');
    if (parts.length === 2 && parts[0] && parts[1]) return { owner: parts[0], repo: parts[1] };
    return null;
  };

  const addToHistory = (repoName: string, imageData: string, visualType: RepoVisualType, style: string) => {
     const newItem: RepoHistoryItem = {
         id: Date.now().toString(),
         repoName,
         imageData,
         visualType,
         style,
         date: new Date()
     };
     onAddToHistory(newItem);
  };

  const handleApiError = async (err: any) => {
      const msg = err.message || JSON.stringify(err);
      const isAuthError = msg.includes("Requested entity was not found") || 
                        msg.includes("permission") || 
                        msg.includes("403") || 
                        msg.includes("PERMISSION_DENIED");

      if (isAuthError) {
          const confirmSwitch = window.confirm(
              "ACCESS DENIED: The Gemini 3 Pro Image model requires a PAID API key with billing enabled.\n\n" +
              "Would you like to open the key selector to provide a valid paid API key?"
          );
          if (confirmSwitch && window.aistudio?.openSelectKey) {
              await window.aistudio.openSelectKey();
              window.location.reload();
          }
      }
      setError(err.message || 'An unexpected error occurred during analysis.');
  }

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPortfolioData(null);
    setFlowData(null);
    setHolographicData(null);
    setIconData(null);
    setGameReport(null);
    setCurrentFileTree(null);

    const repoDetails = parseRepoInput(repoInput);
    if (!repoDetails) {
      setError('Invalid format. Use "owner/repo" or a full GitHub URL.');
      return;
    }

    setLoading(true);
    setCurrentRepoName(repoDetails.repo);
    try {
      setLoadingStage('CONNECTING TO GITHUB');
      const fileTree = await fetchRepoFileTree(repoDetails.owner, repoDetails.repo);

      if (fileTree.length === 0) throw new Error('No relevant code files found in this repository.');
      setCurrentFileTree(fileTree);

      setLoadingStage('GENERATING APP MOCKUP');
      const styleToUse = selectedStyle === 'Custom' ? customStyle : selectedStyle;
      const mockupBase64 = await generateRepoVisual(repoDetails.repo, fileTree, styleToUse, 'portfolio', selectedLanguage, selectedOrientation);
      
      if (mockupBase64) {
        setPortfolioData(mockupBase64);
        addToHistory(repoDetails.repo, mockupBase64, 'portfolio', styleToUse);
      } else {
          throw new Error("Failed to generate mockup.");
      }

      // Automatically trigger game asset suggestions in background/parallel-ish
      setLoadingStage('COMPILING ASSET REPORT');
      const report = await generateGameAssetSuggestions(repoDetails.repo, fileTree);
      setGameReport(report);

    } catch (err: any) {
      handleApiError(err);
    } finally {
      setLoading(false);
      setLoadingStage('');
    }
  };

  const generateType = async (type: RepoVisualType) => {
    if (!currentFileTree || !currentRepoName) return;

    if (type === 'icon' && iconData) {
      const confirmNewIcon = window.confirm("You have already generated an App Icon for this repo. Do you want to generate a new one and replace the current one?");
      if (!confirmNewIcon) return;
    }

    setGeneratingTypes(prev => ({ ...prev, [type]: true }));
    try {
      const styleToUse = selectedStyle === 'Custom' ? customStyle : selectedStyle;
      const orientationToUse = type === 'icon' ? '1:1' : selectedOrientation;
      const data = await generateRepoVisual(currentRepoName, currentFileTree, styleToUse, type, selectedLanguage, orientationToUse);
      if (data) {
          if (type === 'portfolio') setPortfolioData(data);
          else if (type === 'flow') setFlowData(data);
          else if (type === 'holographic') setHolographicData(data);
          else if (type === 'icon') setIconData(data);
          addToHistory(currentRepoName, data, type, styleToUse);
      }
    } catch (err: any) {
      handleApiError(err);
    } finally {
      setGeneratingTypes(prev => ({ ...prev, [type]: false }));
    }
  };

  const loadFromHistory = (item: RepoHistoryItem) => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setCurrentRepoName(item.repoName);
      if (item.visualType === 'portfolio') setPortfolioData(item.imageData);
      else if (item.visualType === 'flow') setFlowData(item.imageData);
      else if (item.visualType === 'holographic') setHolographicData(item.imageData);
      else if (item.visualType === 'icon') setIconData(item.imageData);
  };

  const VisualCard = ({ 
    title, 
    icon: Icon, 
    data, 
    type, 
    isLoading 
  }: { 
    title: string; 
    icon: any; 
    data: string | null; 
    type: RepoVisualType; 
    isLoading: boolean;
  }) => (
    <div className={`glass-panel rounded-3xl p-1.5 flex flex-col h-full min-h-[450px] ${type === 'portfolio' ? 'lg:col-span-2' : ''}`}>
      <div className="px-4 py-3 flex flex-wrap items-center justify-between border-b border-white/5 mb-1.5 shrink-0 gap-2">
        <h3 className="text-sm font-bold text-slate-300 flex items-center gap-2 font-mono uppercase tracking-wider">
          <Icon className="w-4 h-4 text-violet-400" /> {title}
        </h3>
        {data && (
          <div className="flex items-center gap-2 animate-in fade-in">
            <button 
              onClick={() => setFullScreenImage({src: `data:image/png;base64,${data}`, alt: `${currentRepoName} ${title}`})}
              className="text-xs flex items-center gap-2 text-slate-400 hover:text-white transition-colors font-mono p-1.5 rounded-lg hover:bg-white/10"
              title="Full Screen"
            >
              <Maximize className="w-4 h-4" />
            </button>
            <a href={`data:image/png;base64,${data}`} download={`${currentRepoName}-${type}.png`} className="text-xs flex items-center gap-2 text-slate-300 hover:text-white transition-colors font-mono bg-white/5 px-3 py-1.5 rounded-lg hover:bg-white/10 border border-white/10 font-semibold">
              <Download className="w-3 h-3" /> Save
            </a>
          </div>
        )}
      </div>
      
      <div className="flex-1 rounded-2xl overflow-hidden relative flex items-center justify-center group bg-slate-950/30">
        {data ? (
          <div className="w-full h-full flex items-center justify-center relative overflow-hidden">
             <div className="absolute inset-0 bg-slate-950/10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10" />
             <img src={`data:image/png;base64,${data}`} alt={title} className="w-full h-full object-contain animate-in fade-in transition-opacity relative z-20" />
          </div>
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center gap-4 p-6 text-center animate-in fade-in">
               <Loader2 className="w-8 h-8 animate-spin text-violet-500/50" />
               <p className="text-violet-300/50 font-mono text-xs animate-pulse">GENERATING {title.toUpperCase()}...</p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 p-6 text-center">
              <p className="text-slate-500 font-mono text-xs">Awaiting analysis...</p>
              {currentFileTree && (
                <button 
                  onClick={() => generateType(type)}
                  className="px-5 py-2 bg-violet-500/10 hover:bg-violet-500/20 text-violet-400 border border-violet-500/30 rounded-xl font-semibold transition-all flex items-center gap-2 font-mono text-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  GENERATE_{type.toUpperCase()}
                </button>
              )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-10 mb-20">
      
      {fullScreenImage && (
          <ImageViewer 
            src={fullScreenImage.src} 
            alt={fullScreenImage.alt} 
            onClose={() => setFullScreenImage(null)} 
          />
      )}

      {/* Hero Section */}
      <div className="text-center max-w-3xl mx-auto space-y-6">
        <h2 className="text-4xl md:text-6xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-200 to-slate-500 font-sans leading-tight">
          Codebase <span className="text-violet-400">Intelligence</span>.
        </h2>
        <p className="text-slate-400 text-lg md:text-xl font-light tracking-wide">
          Input your repo and see your app mockup instantly. Plus icons, 3D models, and flowcharts.
        </p>
      </div>

      {/* Input Section */}
      <div className="max-w-3xl mx-auto relative z-10">
        <form onSubmit={handleAnalyze} className="glass-panel rounded-2xl p-3 transition-all focus-within:ring-1 focus-within:ring-violet-500/50 focus-within:border-violet-500/50">
          <div className="flex items-center gap-2">
             <div className="pl-3 text-slate-500">
                <Command className="w-5 h-5" />
             </div>
             <input
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="owner/repository"
                className="w-full bg-transparent border-none text-white placeholder:text-slate-600 focus:ring-0 text-lg px-2 py-2 font-mono"
              />
              <div className="pr-1">
                <button
                type="submit"
                disabled={loading || !repoInput.trim()}
                className="px-6 py-2.5 bg-violet-600 hover:bg-violet-500 text-white rounded-xl font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 border border-violet-400/20 font-mono text-sm shadow-lg shadow-violet-500/20"
                >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "RUN_ANALYSIS"}
                </button>
             </div>
          </div>

          <div className="mt-4 pt-4 border-t border-white/5 px-3 pb-2 space-y-5">
             {/* Styles Row */}
             <div className="space-y-2">
                 <div className="flex items-center gap-1.5 text-slate-500 font-mono text-[10px] uppercase tracking-wider">
                     <Palette className="w-3 h-3" /> Select Visual Style:
                 </div>
                 <div className="flex flex-wrap gap-2">
                     {VISUAL_STYLES.map(style => (
                         <button
                            key={style}
                            type="button"
                            onClick={() => setSelectedStyle(style)}
                            className={`text-[11px] px-3 py-1.5 rounded-lg font-mono transition-all border ${
                                selectedStyle === style 
                                ? 'bg-violet-500/20 text-violet-300 border-violet-500/40' 
                                : 'bg-white/5 text-slate-500 border-white/5 hover:border-white/10 hover:text-slate-300'
                            }`}
                         >
                             {style}
                         </button>
                     ))}
                 </div>
             </div>
             
             <div className="flex flex-wrap items-center gap-4">
               <div className="flex flex-col gap-2 min-w-[160px]">
                  <div className="flex items-center gap-1.5 text-slate-500 font-mono text-[10px] uppercase tracking-wider">
                      <ScreenShare className="w-3 h-3" /> Orientation:
                  </div>
                  <div className="relative">
                      <select
                        value={selectedOrientation}
                        onChange={(e) => setSelectedOrientation(e.target.value as RepoVisualOrientation)}
                        className="w-full bg-slate-900/50 border border-white/10 rounded-xl px-4 py-2 text-xs text-slate-300 focus:ring-1 focus:ring-violet-500/50 font-mono appearance-none cursor-pointer"
                      >
                        {ORIENTATIONS.map((opt) => (
                          <option key={opt.value} value={opt.value} className="bg-slate-900 text-slate-300">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-600">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                      </div>
                  </div>
               </div>

               <div className="flex flex-col gap-2 min-w-[160px]">
                  <div className="flex items-center gap-1.5 text-slate-500 font-mono text-[10px] uppercase tracking-wider">
                      <Globe className="w-3 h-3" /> Translation:
                  </div>
                  <div className="relative">
                      <select
                        value={selectedLanguage}
                        onChange={(e) => setSelectedLanguage(e.target.value)}
                        className="w-full bg-slate-900/50 border border-white/10 rounded-xl px-4 py-2 text-xs text-slate-300 focus:ring-1 focus:ring-violet-500/50 font-mono appearance-none cursor-pointer"
                      >
                        {LANGUAGES.map((lang) => (
                          <option key={lang.value} value={lang.value} className="bg-slate-900 text-slate-300">
                            {lang.label}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-600">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                      </div>
                  </div>
               </div>

               {selectedStyle === 'Custom' && (
                   <div className="flex-1 flex flex-col gap-2 min-w-[200px]">
                      <div className="flex items-center gap-1.5 text-slate-500 font-mono text-[10px] uppercase tracking-wider">
                          <Sparkles className="w-3 h-3" /> Custom Style:
                      </div>
                      <input 
                          type="text" 
                          value={customStyle}
                          onChange={(e) => setCustomStyle(e.target.value)}
                          placeholder="e.g., retro-futurism, watercolor..."
                          className="w-full bg-slate-950/50 border border-white/10 rounded-xl px-4 py-2 text-xs text-slate-200 focus:ring-1 focus:ring-violet-500/50 font-mono"
                      />
                   </div>
               )}
             </div>
          </div>
        </form>
      </div>

      {/* Suggested Game Assets Banner */}
      {gameReport && !loading && (
          <div className="max-w-4xl mx-auto glass-panel rounded-3xl p-6 border-amber-500/30 animate-in fade-in slide-in-from-top-4 shadow-neon-amber">
             <div className="flex flex-col md:flex-row items-center gap-6">
                <div className="p-4 bg-amber-500/10 rounded-2xl border border-amber-500/20 shadow-inner">
                   <Gamepad2 className="w-10 h-10 text-amber-400" />
                </div>
                <div className="flex-1 space-y-2 text-center md:text-left">
                   <div className="flex items-center justify-center md:justify-start gap-2">
                       <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 text-[10px] font-bold rounded uppercase tracking-widest font-mono">Game Ready</span>
                       <h3 className="text-xl font-bold text-white">Asset Recommendations Available</h3>
                   </div>
                   <p className="text-slate-400 text-sm leading-relaxed max-w-2xl font-mono opacity-80">
                      {gameReport.summary}
                   </p>
                   {/* Quick Access to first few suggestions */}
                   <div className="flex flex-wrap gap-2 mt-4">
                      {gameReport.suggestions.slice(0, 2).map((s, idx) => (
                        <div key={idx} className="bg-slate-950/40 border border-white/5 rounded-lg px-3 py-1.5 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
                          <span className="text-[10px] font-mono text-slate-300">{s.name}</span>
                        </div>
                      ))}
                      <span className="text-[10px] font-mono text-slate-600 flex items-center">+ {gameReport.suggestions.length - 2} more</span>
                   </div>
                </div>
                <button 
                  onClick={() => onNavigate(ViewMode.GAME_DESIGN, gameReport)}
                  className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold flex items-center gap-2 shadow-xl shadow-amber-500/20 transition-all group shrink-0"
                >
                   Open Asset Studio <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>
             </div>
          </div>
      )}

      {error && (
        <div className="max-w-2xl mx-auto p-4 glass-panel border-red-500/30 rounded-xl flex items-center gap-3 text-red-400 animate-in fade-in slide-in-from-top-2 font-mono text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
          <p className="flex-1">{error}</p>
        </div>
      )}

      {loading && (
        <LoadingState message={loadingStage} type="repo" />
      )}

      {/* Results Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <VisualCard 
            title="App_Mockup_Initial" 
            icon={Layout} 
            data={portfolioData} 
            type="portfolio" 
            isLoading={loading} 
          />
          <VisualCard 
            title="Logical_Flow_Diagram" 
            icon={Layers} 
            data={flowData} 
            type="flow" 
            isLoading={generatingTypes.flow} 
          />
          <VisualCard 
            title="App_Icon" 
            icon={Smartphone} 
            data={iconData} 
            type="icon" 
            isLoading={generatingTypes.icon} 
          />
          <VisualCard 
            title="Holographic_Diorama" 
            icon={Box} 
            data={holographicData} 
            type="holographic" 
            isLoading={generatingTypes.holographic} 
          />
      </div>

      {/* History Section */}
      {history.length > 0 && (
          <div className="pt-16 border-t border-white/5 animate-in fade-in">
              <div className="flex items-center gap-2 mb-8 text-slate-400">
                  <Clock className="w-4 h-4" />
                  <h3 className="text-sm font-mono uppercase tracking-wider">Historical Generations</h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {history.map((item) => (
                      <button 
                        key={item.id}
                        onClick={() => loadFromHistory(item)}
                        className="group bg-slate-900/50 border border-white/5 hover:border-violet-500/50 rounded-2xl overflow-hidden text-left transition-all hover:shadow-neon-violet transform hover:-translate-y-1"
                      >
                          <div className="aspect-video relative overflow-hidden bg-slate-950">
                              <img src={`data:image/png;base64,${item.imageData}`} alt={item.repoName} className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" />
                              <div className="absolute top-3 right-3 bg-slate-900/95 text-white text-[9px] font-bold px-2 py-0.5 rounded-lg border border-white/10 uppercase font-mono">
                                {item.visualType}
                              </div>
                          </div>
                          <div className="p-4 bg-slate-950/40">
                              <p className="text-[13px] font-bold text-white truncate font-mono">{item.repoName}</p>
                              <p className="text-[10px] text-slate-500 mt-1 truncate font-mono opacity-80">{item.style}</p>
                          </div>
                      </button>
                  ))}
              </div>
          </div>
      )}
    </div>
  );
};

export default RepoAnalyzer;
