
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { generateGameAssets, generateGameAssetSuggestions, enhanceSpritePrompt } from '../services/geminiService';
import { fetchRepoFileTree } from '../services/githubService';
import { SpriteHistoryItem, GameAssetReport, AssetSuggestion } from '../types';
import { Gamepad2, Loader2, Download, Sparkles, AlertCircle, Palette, ScreenShare, Globe, Clock, Maximize, Box, Layers, ArrowRight, Wand2, Play, Pause, Settings2, RefreshCcw, CheckCircle2, Video, CheckSquare, ListChecks, Github, Search, Scissors, Move, Eraser, Trees, Rocket, Swords, Zap, Filter, Tag, Plus } from 'lucide-react';
import { LoadingState } from './LoadingState';
import ImageViewer from './ImageViewer';

interface GameDesignerProps {
    history: SpriteHistoryItem[];
    onAddToHistory: (item: SpriteHistoryItem) => void;
    suggestions?: GameAssetReport | null;
}

const GAME_PERSPECTIVES = [
    "Side Scroller (2D)",
    "Top-Down (Bird's Eye)",
    "Isometric (2.5D)",
    "3/4 Perspective (RPG Style)",
    "Doll House (Cutaway)",
    "First Person HUD",
    "Custom Angle"
];

const ART_STYLES = [
    "Pixel Art (16-bit)",
    "Hand-Drawn Illustration",
    "Vector Minimalist",
    "Cyberpunk Neon",
    "Dark Fantasy Oil",
    "Skeuomorphic 3D",
    "Custom Style"
];

const CATEGORIES = [
    { label: "Monsters", icon: Swords },
    { label: "Bosses", icon: Zap },
    { label: "Hero", icon: Rocket },
    { label: "Items", icon: Box },
    { label: "Tiles", icon: Layers },
    { label: "NPCs", icon: Globe },
    { label: "Dungeons", icon: Trees },
    { label: "Towns", icon: Globe }
];

const PROMPT_CHIPS = [
    "Vibrant Colors", "High Contrast", "Moody Lighting", "Cell Shaded", "Glow Effects", 
    "Aura", "Magic", "Heavy Shadows", "8-bit", "Symmetrical", "Detailed Textures"
];

const PLAYGROUND_BACKGROUNDS = [
    { name: 'Enchanted Forest', class: 'bg-gradient-to-b from-emerald-900 to-slate-900', secondary: 'bg-emerald-800/20' },
    { name: 'Neon City', class: 'bg-gradient-to-b from-indigo-950 to-purple-950', secondary: 'bg-pink-500/10' },
    { name: 'Underworld', class: 'bg-gradient-to-b from-red-950 to-black', secondary: 'bg-orange-500/10' }
];

const GameDesigner: React.FC<GameDesignerProps> = ({ history, onAddToHistory, suggestions: initialSuggestions }) => {
    const [repoInput, setRepoInput] = useState('');
    const [contextInput, setContextInput] = useState('');
    const [assetDesc, setAssetDesc] = useState('');
    const [selectedPerspective, setSelectedPerspective] = useState(GAME_PERSPECTIVES[0]);
    const [selectedStyle, setSelectedStyle] = useState(ART_STYLES[0]);
    const [customPerspective, setCustomPerspective] = useState('');
    const [customStyle, setCustomStyle] = useState('');
    const [loading, setLoading] = useState(false);
    const [imageData, setImageData] = useState<string | null>(null);
    const [processedImageData, setProcessedImageData] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loadingStage, setLoadingStage] = useState('');
    
    // Aligner States
    const [offsetX, setOffsetX] = useState(0);
    const [offsetY, setOffsetY] = useState(0);
    const [frameScale, setFrameScale] = useState(100);
    const [gridSize, setGridSize] = useState(4);
    
    // Background removal
    const [isAlphaActive, setIsAlphaActive] = useState(false);
    const [alphaTolerance, setAlphaTolerance] = useState(240); // User can tune this to fix white border
    const [showTransparencyGrid, setShowTransparencyGrid] = useState(true);
    
    // Playground States
    const [activePlaygroundBg, setActivePlaygroundBg] = useState(0);
    const [playgroundScroll, setPlaygroundScroll] = useState(0);

    // Repository Scan State
    const [activeSuggestions, setActiveSuggestions] = useState<GameAssetReport | null>(initialSuggestions || null);
    const [isScanning, setIsScanning] = useState(false);

    // Animation Preview States
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [previewFrame, setPreviewFrame] = useState(0);
    const [fps, setFps] = useState(8);
    
    // Recording state
    const [isRecording, setIsRecording] = useState(false);

    // Viewer State
    const [fullScreenImage, setFullScreenImage] = useState<{src: string, alt: string} | null>(null);

    useEffect(() => {
        if (initialSuggestions) {
            setActiveSuggestions(initialSuggestions);
            setContextInput(`Repo: ${initialSuggestions.repoName}`);
        }
    }, [initialSuggestions]);

    // Animation Loop & Playground Scroll
    useEffect(() => {
        let interval: any;
        if (isPreviewing && imageData) {
            interval = setInterval(() => {
                setPreviewFrame(f => (f + 1) % (gridSize * gridSize));
                setPlaygroundScroll(s => (s + 2) % 100);
            }, 1000 / fps);
        }
        return () => clearInterval(interval);
    }, [isPreviewing, imageData, gridSize, fps]);

    // Handle Alpha Clipping with Tolerance
    const processImageAlpha = async (base64: string, tolerance: number) => {
        return new Promise<string>((resolve) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) return resolve(base64);
                
                ctx.drawImage(img, 0, 0);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = imageData.data;
                
                // Sensitivity tuning for background removal
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    // If pixel is within tolerance of white
                    if (r > tolerance && g > tolerance && b > tolerance) {
                        data[i + 3] = 0; // Transparent
                    }
                }
                ctx.putImageData(imageData, 0, 0);
                resolve(canvas.toDataURL('image/png').split(',')[1]);
            };
            img.src = `data:image/png;base64,${base64}`;
        });
    };

    // Update alpha processing when tolerance changes if active
    useEffect(() => {
        if (isAlphaActive && imageData) {
            processImageAlpha(imageData, alphaTolerance).then(setProcessedImageData);
        }
    }, [alphaTolerance, isAlphaActive]);

    const toggleAlpha = async () => {
        if (!imageData) return;
        if (!isAlphaActive) {
            setLoadingStage('EXTRACTING BACKGROUND...');
            const processed = await processImageAlpha(imageData, alphaTolerance);
            setProcessedImageData(processed);
            setIsAlphaActive(true);
            setLoadingStage('');
        } else {
            setProcessedImageData(imageData);
            setIsAlphaActive(false);
        }
    };

    const handleRepoScan = async (e: React.FormEvent, additionalContext: string = "") => {
        if (e) e.preventDefault();
        const input = repoInput.trim() || activeSuggestions?.repoName;
        if (!input) return;

        let owner = '', repo = '';
        if (input.includes('/')) {
            const parts = input.replace('https://github.com/', '').split('/');
            owner = parts[0];
            repo = parts[1];
        } else {
            repo = input;
            owner = 'user'; // placeholder
        }

        setIsScanning(true);
        setError(null);
        setLoadingStage('ARCHITECTING IDEAS...');
        try {
            // Re-scan with potential new context/categories
            const fileTree = owner !== 'user' ? await fetchRepoFileTree(owner, repo) : [];
            const report = await generateGameAssetSuggestions(repo, fileTree, additionalContext);
            setActiveSuggestions(report);
            setContextInput(`Repo: ${repo} - ${additionalContext}`);
        } catch (err: any) {
            setError(err.message || "Failed to scan repository.");
        } finally {
            setIsScanning(false);
            setLoadingStage('');
        }
    };

    const handleEnhancePrompt = async () => {
        if (!assetDesc.trim()) return;
        setLoadingStage('ENHANCING PROMPT...');
        try {
            const enhanced = await enhanceSpritePrompt(assetDesc);
            setAssetDesc(enhanced);
        } finally {
            setLoadingStage('');
        }
    };

    const handleAddChip = (chip: string) => {
        setAssetDesc(prev => prev.includes(chip) ? prev : prev + (prev ? ', ' : '') + chip);
    };

    const handleGenerate = async (e?: React.FormEvent, overrideDesc?: string, overridePerspective?: string) => {
        if (e) e.preventDefault();
        
        const description = overrideDesc || assetDesc;
        const perspective = overridePerspective || (selectedPerspective === 'Custom Angle' ? customPerspective : selectedPerspective);
        const style = selectedStyle === 'Custom Style' ? customStyle : selectedStyle;

        if (!description.trim()) {
            setError("Please describe what sprite sheet you need.");
            return;
        }
        
        setLoading(true);
        setError(null);
        setImageData(null);
        setProcessedImageData(null);
        setIsAlphaActive(false);
        setIsPreviewing(false);
        setLoadingStage('FORGING ASSETS...');

        try {
            const resultImage = await generateGameAssets(
                contextInput,
                description,
                perspective,
                style,
                (stage) => setLoadingStage(stage)
            );
            
            if (resultImage) {
                setImageData(resultImage);
                setProcessedImageData(resultImage);
                onAddToHistory({
                    id: Date.now().toString(),
                    description: description,
                    perspective: perspective,
                    imageData: resultImage,
                    date: new Date()
                });
                setIsPreviewing(true);
            } else {
                throw new Error("Failed to generate assets.");
            }
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred.");
        } finally {
            setLoading(false);
            setLoadingStage('');
        }
    };

    const loadFromHistory = (item: SpriteHistoryItem) => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setAssetDesc(item.description);
        setSelectedPerspective(item.perspective);
        setImageData(item.imageData);
        setProcessedImageData(item.imageData);
        setIsAlphaActive(false);
        setIsPreviewing(true);
    };

    const exportAnimation = async () => {
        if (!processedImageData || isRecording) return;
        
        setIsRecording(true);
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const img = new Image();
        img.src = `data:image/png;base64,${processedImageData}`;
        await new Promise(resolve => img.onload = resolve);

        const stream = canvas.captureStream(fps);
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
        const chunks: Blob[] = [];

        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `animation-${Date.now()}.webm`;
            a.click();
            setIsRecording(false);
        };

        recorder.start();
        
        let currentRecordFrame = 0;
        const totalFrames = gridSize * gridSize;
        const recordInterval = setInterval(() => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const frameWidth = (img.width / gridSize);
            const frameHeight = (img.height / gridSize);
            
            const sx = (currentRecordFrame % gridSize) * frameWidth + offsetX;
            const sy = Math.floor(currentRecordFrame / gridSize) * frameHeight + offsetY;
            
            ctx.drawImage(img, sx, sy, frameWidth * (frameScale / 100), frameHeight * (frameScale / 100), 0, 0, canvas.width, canvas.height);
            
            currentRecordFrame++;
            if (currentRecordFrame >= totalFrames) {
                clearInterval(recordInterval);
                recorder.stop();
            }
        }, 1000 / fps);
    };

    const activeImage = processedImageData || imageData;

    return (
        <div className="max-w-7xl mx-auto space-y-10 mb-20 px-4">
            {fullScreenImage && (
                <ImageViewer 
                    src={fullScreenImage.src} 
                    alt={fullScreenImage.alt} 
                    onClose={() => setFullScreenImage(null)} 
                />
            )}

            {/* Header with Repo Input */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1">
                    <div className="flex items-center gap-2 text-amber-500 font-mono text-[10px] uppercase tracking-widest">
                        <Gamepad2 className="w-4 h-4" /> Sprites & Mechanics Studio
                    </div>
                    <h2 className="text-4xl font-black text-white tracking-tighter uppercase">
                        Sprite_<span className="text-amber-500">Forge</span>
                    </h2>
                </div>
                
                <form onSubmit={handleRepoScan} className="flex-1 max-w-lg">
                    <div className="relative group">
                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                            <Github className="w-5 h-5 text-slate-500 group-focus-within:text-amber-500 transition-colors" />
                        </div>
                        <input 
                            type="text" 
                            value={repoInput}
                            onChange={(e) => setRepoInput(e.target.value)}
                            placeholder="Scan repository for asset needs..."
                            className="w-full bg-slate-900/50 border border-white/10 rounded-2xl py-3 pl-12 pr-28 text-sm text-white placeholder:text-slate-600 focus:ring-1 focus:ring-amber-500/50 transition-all font-mono"
                        />
                        <button 
                            type="submit"
                            disabled={isScanning || !repoInput.trim()}
                            className="absolute right-2 top-2 bottom-2 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl flex items-center gap-2 transition-all"
                        >
                            {isScanning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                            SCAN
                        </button>
                    </div>
                </form>
            </div>

            {/* Category Selector Bar */}
            <div className="flex overflow-x-auto gap-4 pb-2 no-scrollbar">
                {CATEGORIES.map(cat => (
                    <button 
                        key={cat.label}
                        onClick={(e) => handleRepoScan(e as any, `Suggest assets for: ${cat.label}`)}
                        className="flex-shrink-0 px-4 py-2 bg-slate-900/50 hover:bg-amber-500/10 border border-white/10 hover:border-amber-500/30 rounded-xl flex items-center gap-2 transition-all group"
                    >
                        <cat.icon className="w-4 h-4 text-slate-500 group-hover:text-amber-400" />
                        <span className="text-xs font-mono font-bold text-slate-400 group-hover:text-white uppercase">{cat.label}</span>
                    </button>
                ))}
            </div>

            {/* Asset Requirements List */}
            {activeSuggestions && (
                <section className="animate-in fade-in slide-in-from-top-4 duration-700">
                    <div className="glass-panel rounded-[2rem] overflow-hidden border-amber-500/20 shadow-2xl">
                        <div className="bg-amber-500/10 px-8 py-5 border-b border-amber-500/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <div className="p-2.5 bg-amber-500 rounded-xl shadow-lg shadow-amber-500/20">
                                    <ListChecks className="w-5 h-5 text-slate-950" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-white uppercase tracking-tight font-mono">Suggested_Assets</h3>
                                    <p className="text-[10px] text-amber-200/60 font-mono italic">Analysis complete: {activeSuggestions.repoName}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4">
                                <button 
                                    onClick={(e) => handleRepoScan(e as any, "Provide 5 more unique asset ideas.")}
                                    className="flex items-center gap-2 text-[10px] font-mono font-bold text-amber-500 hover:text-amber-400 transition-colors bg-white/5 px-3 py-1.5 rounded-lg border border-amber-500/20"
                                >
                                    <Plus className="w-3 h-3" /> GENERATE_MORE_IDEAS
                                </button>
                                <button onClick={() => setActiveSuggestions(null)} className="text-[10px] font-mono text-slate-500 hover:text-slate-300 transition-colors uppercase">Dismiss</button>
                            </div>
                        </div>
                        
                        <div className="p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-950/20">
                            {activeSuggestions.suggestions.map((s, idx) => (
                                <button 
                                    key={idx}
                                    onClick={() => handleGenerate(undefined, s.description, s.perspective)}
                                    className="group relative flex flex-col p-5 bg-slate-900/40 hover:bg-slate-900/60 border border-white/5 hover:border-amber-500/40 rounded-2xl transition-all duration-300 text-left"
                                >
                                    <div className="flex justify-between items-start mb-3">
                                        <h4 className="text-sm font-bold text-white group-hover:text-amber-400 transition-colors truncate pr-4">{s.name}</h4>
                                        <Wand2 className="w-4 h-4 text-amber-500/20 group-hover:text-amber-500 transition-colors" />
                                    </div>
                                    <p className="text-[11px] text-slate-500 line-clamp-2 mb-4 font-mono leading-relaxed h-8">
                                        {s.reason}
                                    </p>
                                    <div className="mt-auto px-3 py-1 bg-amber-500/5 border border-amber-500/10 rounded-lg text-[9px] font-mono text-amber-500 uppercase tracking-widest text-center group-hover:bg-amber-500 group-hover:text-slate-950 transition-all">
                                        Generate_{s.name}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Error Display */}
            {error && (
                <div className="glass-panel border-red-500/30 p-4 rounded-2xl flex items-center gap-3 text-red-400 animate-in fade-in font-mono text-sm">
                    <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
                    <p className="flex-1">{error}</p>
                </div>
            )}

            {/* Main Work Area */}
            <div className="grid lg:grid-cols-12 gap-8">
                {/* Configuration Sidebar */}
                <aside className="lg:col-span-4 space-y-6">
                    <div className="glass-panel rounded-[2rem] p-8 space-y-8 sticky top-24 shadow-xl">
                         <div className="flex items-center justify-between border-b border-white/5 pb-4">
                            <h3 className="text-xs font-bold text-white uppercase tracking-widest font-mono">Asset_Foundry</h3>
                            <button onClick={() => { setAssetDesc(''); setContextInput(''); }} className="text-slate-500 hover:text-white transition-colors" title="Clear">
                                <RefreshCcw className="w-4 h-4" />
                            </button>
                         </div>

                         <form onSubmit={handleGenerate} className="space-y-6">
                            <div className="space-y-3">
                                <label className="text-[10px] text-amber-500 font-mono tracking-widest flex items-center gap-2 uppercase font-bold">
                                    <Globe className="w-3 h-3" /> Game_Universe
                                </label>
                                <input
                                    type="text"
                                    value={contextInput}
                                    onChange={(e) => setContextInput(e.target.value)}
                                    placeholder="e.g. 2D Cyberpunk Platformer"
                                    className="w-full bg-slate-950/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder:text-slate-700 focus:ring-1 focus:ring-amber-500/50 font-mono transition-all"
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] text-amber-400 font-mono tracking-widest flex items-center gap-2 uppercase font-bold">
                                        <Box className="w-3 h-3" /> Sprite_Prompt
                                    </label>
                                    <button 
                                        type="button"
                                        onClick={handleEnhancePrompt}
                                        disabled={!assetDesc.trim() || loading}
                                        className="text-[9px] font-mono font-bold text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1.5 px-2 py-1 bg-emerald-500/10 rounded-lg border border-emerald-500/20 disabled:opacity-50"
                                    >
                                        <Sparkles className="w-3 h-3" /> ENHANCE_PROMPT
                                    </button>
                                </div>
                                <textarea
                                    value={assetDesc}
                                    onChange={(e) => setAssetDesc(e.target.value)}
                                    placeholder="A robot character running with orange glows, 8 frames..."
                                    className="w-full h-32 bg-slate-950/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-slate-200 placeholder:text-slate-700 focus:ring-1 focus:ring-amber-500/50 font-mono resize-none leading-relaxed"
                                />
                                {/* Prompt Chips */}
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    <div className="flex items-center gap-1 text-[9px] text-slate-600 font-mono uppercase mr-1"><Tag className="w-3 h-3" /> Ideas:</div>
                                    {PROMPT_CHIPS.map(chip => (
                                        <button 
                                            key={chip}
                                            type="button"
                                            onClick={() => handleAddChip(chip)}
                                            className="px-2 py-1 bg-white/5 hover:bg-white/10 text-[9px] font-mono text-slate-500 hover:text-slate-300 rounded-md border border-white/5 transition-all"
                                        >
                                            {chip}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-[9px] text-slate-500 font-mono uppercase tracking-widest">Projection</label>
                                    <select
                                        value={selectedPerspective}
                                        onChange={(e) => setSelectedPerspective(e.target.value)}
                                        className="w-full bg-slate-950/50 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-slate-300 focus:ring-1 focus:ring-amber-500/50 font-mono appearance-none cursor-pointer"
                                    >
                                        {GAME_PERSPECTIVES.map(p => <option key={p} value={p}>{p}</option>)}
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[9px] text-slate-500 font-mono uppercase tracking-widest">Visual_Style</label>
                                    <select
                                        value={selectedStyle}
                                        onChange={(e) => setSelectedStyle(e.target.value)}
                                        className="w-full bg-slate-950/50 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-slate-300 focus:ring-1 focus:ring-amber-500/50 font-mono appearance-none cursor-pointer"
                                    >
                                        {ART_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                                    </select>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading || !assetDesc.trim()}
                                className="w-full py-4 bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 rounded-2xl font-black transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 font-mono text-sm tracking-widest shadow-xl shadow-orange-500/20 active:scale-95"
                            >
                                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                                RENDER_NOW
                            </button>
                         </form>
                    </div>
                </aside>

                {/* Content & Playground */}
                <main className="lg:col-span-8 space-y-8">
                    {activeImage || loading ? (
                        <div className="space-y-8">
                            {/* Technical Sequencer & Tuning */}
                            <div className="glass-panel rounded-[2rem] p-8 animate-in slide-in-from-bottom-4 duration-700 shadow-xl border-white/10">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8 border-b border-white/5 pb-6">
                                    <div className="space-y-1">
                                        <h4 className="text-lg font-bold text-white flex items-center gap-3 font-mono uppercase tracking-wide">
                                            <Play className="w-5 h-5 text-emerald-400" /> Animation_Sequencer
                                        </h4>
                                        <p className="text-[10px] text-slate-500 font-mono">Precision frame alignment & advanced alpha processing.</p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <button 
                                            onClick={() => setShowTransparencyGrid(!showTransparencyGrid)}
                                            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 border active:scale-95 ${showTransparencyGrid ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30 shadow-neon-indigo' : 'bg-white/5 text-slate-500 border-white/10 hover:text-slate-300'}`}
                                            title="Toggle Transparency Grid"
                                        >
                                            <Layers className="w-3.5 h-3.5" /> GRID
                                        </button>
                                        <button 
                                            onClick={toggleAlpha}
                                            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 border active:scale-95 ${isAlphaActive ? 'bg-amber-500/20 text-amber-400 border-amber-500/30 shadow-neon-amber' : 'bg-white/5 text-slate-500 border-white/10 hover:text-slate-300'}`}
                                            title="Extract White Background"
                                        >
                                            <Eraser className="w-3.5 h-3.5" /> {isAlphaActive ? 'ALPHA_ON' : 'REMOVE_BG'}
                                        </button>
                                        <div className="w-px h-6 bg-white/10 hidden md:block" />
                                        <button 
                                            onClick={() => setIsPreviewing(!isPreviewing)}
                                            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-2 border active:scale-95 ${isPreviewing ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shadow-neon-emerald'}`}
                                        >
                                            {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                        </button>
                                        <div className="flex items-center gap-1">
                                            {/* PNG Download Tool for Full Sprite Sheet */}
                                            <a 
                                                href={`data:image/png;base64,${activeImage}`} 
                                                download="sprite-sheet.png" 
                                                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg active:scale-95 transition-all"
                                                title="Download Entire Sprite Sheet PNG"
                                            >
                                                <Download className="w-3.5 h-3.5" /> SHEET_PNG
                                            </a>
                                            <button 
                                                onClick={exportAnimation}
                                                disabled={isRecording}
                                                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl font-bold text-xs flex items-center gap-2 border border-white/10 transition-all disabled:opacity-50"
                                                title="Export current animation loop as WebM"
                                            >
                                                {isRecording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                                                ANIMATION
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-8 items-center">
                                    {/* Preview Viewport */}
                                    <div className="flex flex-col items-center gap-6">
                                        <div className="relative group p-1.5 bg-white/5 rounded-3xl border border-white/10 shadow-inner">
                                            <div 
                                                className={`w-56 h-56 rounded-2xl shadow-2xl relative overflow-hidden border border-white/10 ${showTransparencyGrid ? 'bg-[#1a1a1a]' : 'bg-slate-950'}`}
                                                style={showTransparencyGrid ? {backgroundImage: 'linear-gradient(45deg, #222 25%, transparent 25%), linear-gradient(-45deg, #222 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #222 75%), linear-gradient(-45deg, transparent 75%, #222 75%)', backgroundSize: '16px 16px'} : {}}
                                            >
                                                {loading ? (
                                                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm z-20">
                                                        <Loader2 className="w-12 h-12 animate-spin text-amber-500" />
                                                    </div>
                                                ) : activeImage && (
                                                    <div 
                                                        className="w-full h-full"
                                                        style={{
                                                            backgroundImage: `url(data:image/png;base64,${activeImage})`,
                                                            backgroundSize: `${gridSize * 100}% ${gridSize * 100}%`,
                                                            backgroundPosition: `calc(${(previewFrame % gridSize) * (100 / (gridSize - 1))}% + ${offsetX}px) calc(${Math.floor(previewFrame / gridSize) * (100 / (gridSize - 1))}% + ${offsetY}px)`,
                                                            transform: `scale(${frameScale / 100})`,
                                                            imageRendering: 'pixelated'
                                                        }}
                                                    />
                                                )}
                                            </div>
                                            <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-[9px] font-mono text-slate-500 uppercase tracking-widest whitespace-nowrap">
                                                Frame {previewFrame + 1} / {gridSize * gridSize} • {fps} FPS
                                            </div>
                                        </div>
                                    </div>

                                    {/* Tuning Controls */}
                                    <div className="bg-slate-950/60 rounded-3xl p-6 border border-white/5 space-y-6">
                                        {/* Alpha Tolerance Slider (Fixes White Border) */}
                                        <div className={`space-y-4 transition-all ${isAlphaActive ? 'opacity-100' : 'opacity-40 grayscale pointer-events-none'}`}>
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-[10px] text-amber-400 font-mono uppercase tracking-widest">
                                                    <Eraser className="w-3.5 h-3.5" /> Alpha_Clipping_Tolerance
                                                </div>
                                                <span className="text-[10px] font-mono text-slate-500">{alphaTolerance} / 255</span>
                                            </div>
                                            <input 
                                                type="range" min="150" max="254" step="1" 
                                                value={alphaTolerance} 
                                                onChange={(e) => setAlphaTolerance(Number(e.target.value))} 
                                                className="w-full h-1.5 bg-white/5 rounded-full appearance-none accent-amber-500" 
                                            />
                                            <p className="text-[8px] text-slate-600 font-mono">Lower tolerance removes more "near-white" pixels to prevent halo borders.</p>
                                        </div>

                                        <div className="space-y-4 pt-2 border-t border-white/5">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                                                    <Move className="w-3.5 h-3.5" /> Offset_XY
                                                </div>
                                                <button onClick={() => {setOffsetX(0); setOffsetY(0);}} className="text-[10px] text-amber-500/60 hover:text-amber-500 font-mono transition-colors">RESET</button>
                                            </div>
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <div className="flex justify-between text-[10px] font-mono text-slate-400"><span>X: {offsetX}px</span></div>
                                                    <input type="range" min="-100" max="100" value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} className="w-full h-1.5 bg-white/5 rounded-full appearance-none accent-amber-500" />
                                                </div>
                                                <div className="space-y-2">
                                                    <div className="flex justify-between text-[10px] font-mono text-slate-400"><span>Y: {offsetY}px</span></div>
                                                    <input type="range" min="-100" max="100" value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} className="w-full h-1.5 bg-white/5 rounded-full appearance-none accent-amber-500" />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/5">
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Scale: {frameScale}%</label>
                                                <input type="range" min="50" max="200" value={frameScale} onChange={(e) => setFrameScale(Number(e.target.value))} className="w-full h-1.5 bg-white/5 rounded-full appearance-none accent-emerald-500" />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-mono text-slate-500 uppercase">Playback FPS</label>
                                                <select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs font-mono text-emerald-500 appearance-none">
                                                    {[4, 6, 8, 12, 16, 24, 30].map(s => <option key={s} value={s}>{s} FPS</option>)}
                                                </select>
                                            </div>
                                        </div>
                                        
                                        <div className="pt-2">
                                            <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block mb-2">Grid_Matrix</label>
                                            <div className="flex gap-2">
                                                {[4, 6, 8].map(s => (
                                                    <button 
                                                        key={s}
                                                        onClick={() => setGridSize(s)}
                                                        className={`flex-1 py-2 text-[11px] font-mono rounded-xl border transition-all ${gridSize === s ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' : 'bg-slate-900 text-slate-500 border-white/5 hover:text-slate-300'}`}
                                                    >
                                                        {s}x{s}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Live Playground */}
                            {activeImage && isPreviewing && (
                                <div className="glass-panel rounded-[2rem] overflow-hidden border-white/10 animate-in fade-in slide-in-from-bottom-6 duration-1000">
                                    <div className="px-8 py-5 bg-slate-900/40 border-b border-white/5 flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-emerald-500/10 rounded-lg">
                                                <Trees className="w-4 h-4 text-emerald-500" />
                                            </div>
                                            <div>
                                                <h4 className="text-sm font-bold text-white font-mono uppercase tracking-widest">Environment_Sim</h4>
                                                <p className="text-[9px] text-slate-500 font-mono">Real-time asset testing playground</p>
                                            </div>
                                        </div>
                                        <div className="flex gap-2">
                                            {PLAYGROUND_BACKGROUNDS.map((bg, idx) => (
                                                <button 
                                                    key={idx}
                                                    onClick={() => setActivePlaygroundBg(idx)}
                                                    className={`px-3 py-1.5 rounded-lg text-[10px] font-mono transition-all border ${activePlaygroundBg === idx ? 'bg-white/10 text-white border-white/20' : 'bg-transparent text-slate-500 border-transparent hover:border-white/10'}`}
                                                >
                                                    {bg.name.toUpperCase()}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    
                                    <div className={`h-64 relative overflow-hidden flex items-center justify-center transition-colors duration-1000 ${PLAYGROUND_BACKGROUNDS[activePlaygroundBg].class}`}>
                                        {/* Parallax Layers */}
                                        <div className="absolute inset-0 flex items-center overflow-hidden opacity-30">
                                            <div 
                                                className="flex whitespace-nowrap animate-in fade-in duration-1000"
                                                style={{ transform: `translateX(-${playgroundScroll}%)` }}
                                            >
                                                {Array.from({length: 10}).map((_, i) => (
                                                    <div key={i} className="flex gap-48 px-24">
                                                        <Rocket className="w-24 h-24 text-white/10 rotate-12" />
                                                        <Trees className="w-32 h-32 text-white/10" />
                                                        <Swords className="w-20 h-20 text-white/10 -rotate-12" />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                        
                                        {/* The Floor */}
                                        <div className="absolute bottom-0 inset-x-0 h-16 bg-black/40 border-t border-white/5 backdrop-blur-sm" />
                                        
                                        {/* Sprite Entity */}
                                        <div className="relative z-10 filter drop-shadow-[0_10px_15px_rgba(0,0,0,0.8)]">
                                             <div 
                                                className="w-40 h-40"
                                                style={{
                                                    backgroundImage: `url(data:image/png;base64,${activeImage})`,
                                                    backgroundSize: `${gridSize * 100}% ${gridSize * 100}%`,
                                                    backgroundPosition: `calc(${(previewFrame % gridSize) * (100 / (gridSize - 1))}% + ${offsetX}px) calc(${Math.floor(previewFrame / gridSize) * (100 / (gridSize - 1))}% + ${offsetY}px)`,
                                                    transform: `scale(${frameScale / 100})`,
                                                    imageRendering: 'pixelated'
                                                }}
                                            />
                                            {/* Particle Effect Placeholder */}
                                            <div className={`absolute bottom-4 left-1/2 -translate-x-1/2 w-8 h-2 rounded-full blur-md animate-pulse ${PLAYGROUND_BACKGROUNDS[activePlaygroundBg].secondary}`} />
                                        </div>

                                        <div className="absolute top-4 left-4 flex items-center gap-2">
                                            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-ping" />
                                            <span className="text-[9px] font-mono text-emerald-400 font-bold tracking-widest">LIVE_RENDER_SIM</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Original Source View (Collapsible) */}
                            <div className="glass-panel rounded-[2rem] overflow-hidden border-white/5 opacity-40 hover:opacity-100 transition-opacity">
                                <details className="group">
                                    <summary className="px-8 py-4 flex items-center justify-between cursor-pointer list-none">
                                        <div className="flex items-center gap-4">
                                            <Layers className="w-4 h-4 text-slate-500" />
                                            <span className="text-xs font-bold font-mono text-slate-400 uppercase tracking-widest">Raw_Source_Material</span>
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-600 transition-transform group-open:rotate-180">▼</div>
                                    </summary>
                                    <div className="p-8 bg-black/40 flex items-center justify-center border-t border-white/5">
                                         <img src={`data:image/png;base64,${imageData}`} alt="Raw Output" className="max-w-xs h-auto rounded-lg shadow-2xl opacity-60" />
                                    </div>
                                </details>
                            </div>
                        </div>
                    ) : (
                        <div className="glass-panel rounded-[2rem] aspect-video flex flex-col items-center justify-center p-12 text-center space-y-8 bg-slate-900/10 border-dashed border-2 border-white/5 opacity-40">
                            <Gamepad2 className="w-20 h-20 text-slate-800" />
                            <div className="space-y-2">
                                <h3 className="text-xl font-black text-slate-700 uppercase tracking-tighter">Assembler_Offline</h3>
                                <p className="text-slate-600 text-xs font-mono max-w-sm mx-auto uppercase tracking-widest leading-relaxed">
                                    Begin by scanning a repository for asset needs or providing a custom description.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Generation History Timeline */}
                    {history.length > 0 && (
                        <div className="pt-12 animate-in fade-in">
                            <div className="flex items-center gap-3 mb-8">
                                <Clock className="w-5 h-5 text-slate-600" />
                                <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest font-mono">Forge_Archives</h3>
                                <div className="h-px flex-1 bg-white/5" />
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                                {history.map((item) => (
                                    <button 
                                        key={item.id}
                                        onClick={() => loadFromHistory(item)}
                                        className="group bg-slate-900/30 border border-white/5 hover:border-amber-500/50 rounded-2xl overflow-hidden text-left transition-all duration-500 hover:shadow-neon-amber hover:-translate-y-2"
                                    >
                                        <div className="aspect-square relative overflow-hidden bg-slate-950 flex items-center justify-center border-b border-white/5">
                                            <img src={`data:image/png;base64,${item.imageData}`} alt={item.description} className="w-full h-full object-cover opacity-50 group-hover:opacity-100 transition-all duration-700" />
                                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 to-transparent opacity-60" />
                                        </div>
                                        <div className="p-3 bg-slate-900/50">
                                            <p className="text-[9px] font-black text-white truncate font-mono uppercase tracking-widest">{item.perspective}</p>
                                            <p className="text-[8px] text-slate-500 truncate font-mono italic opacity-60">"{item.description}"</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
};

export default GameDesigner;
