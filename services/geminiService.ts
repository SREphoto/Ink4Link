
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GoogleGenAI, Type, Modality } from "@google/genai";
import { RepoFileTree, Citation, RepoVisualType, RepoVisualOrientation, GameAssetReport } from '../types';

const getAiClient = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

export interface InfographicResult {
    imageData: string | null;
    citations: Citation[];
}

export async function enhanceSpritePrompt(prompt: string): Promise<string> {
    const ai = getAiClient();
    const systemInstruction = "You are a professional game asset prompt engineer. Transform the user's simple sprite description into a highly detailed, professional prompt for an image generation model. Focus on lighting, texture, consistency, and specific game-art details. Keep it under 100 words.";
    
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-preview',
            contents: { parts: [{ text: `User Prompt: ${prompt}` }] },
            config: { systemInstruction }
        });
        return response.text || prompt;
    } catch (error) {
        return prompt;
    }
}

export async function generateGameAssetSuggestions(
    repoName: string,
    fileTree: RepoFileTree[],
    additionalContext: string = ""
): Promise<GameAssetReport> {
    const ai = getAiClient();
    const limitedTree = fileTree.slice(0, 100).map(f => f.path).join(', ');
    
    const prompt = `You are a professional game technical artist and creative director.
    Analyze the repository and the additional context, then suggest a "Game Asset Report".
    Context: ${additionalContext}
    
    Identify what kind of game or application this might be, and suggest specific sprite sheets or visual assets.
    Always try to include ideas for: Monsters, Bosses, Heroes, Items, Environment Tiles, NPCs, Dungeons, and Towns.
    
    REPO NAME: ${repoName}
    FILE TREE: ${limitedTree}
    
    The response must be in JSON format matching this schema:
    {
      "repoName": "string",
      "summary": "A brief 2-sentence creative vision for the game/app based on the code.",
      "suggestions": [
        {
          "name": "Asset Name",
          "description": "Detailed prompt for generating a sprite sheet",
          "perspective": "The ideal perspective (e.g. Side Scroller, Top-Down)",
          "reason": "Why this asset is relevant to the repository contents"
        }
      ]
    }`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-preview',
            contents: { parts: [{ text: prompt }] },
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        repoName: { type: Type.STRING },
                        summary: { type: Type.STRING },
                        suggestions: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    name: { type: Type.STRING },
                                    description: { type: Type.STRING },
                                    perspective: { type: Type.STRING },
                                    reason: { type: Type.STRING }
                                },
                                required: ["name", "description", "perspective", "reason"]
                            }
                        }
                    },
                    required: ["repoName", "summary", "suggestions"]
                }
            }
        });

        return JSON.parse(response.text || "{}") as GameAssetReport;
    } catch (error) {
        console.error("Failed to generate game asset suggestions:", error);
        return {
            repoName,
            summary: "Analysis failed, but you can still generate custom assets manually.",
            suggestions: []
        };
    }
}

export async function generateGameAssets(
    context: string,
    description: string,
    perspective: string,
    style: string,
    onProgress?: (stage: string) => void
): Promise<string | null> {
    const ai = getAiClient();
    if (onProgress) onProgress("CONCEPTUALIZING ASSETS...");

    const prompt = `Create a professional high-fidelity 2D game sprite sheet for a game project.
    
    CONTEXT: ${context}
    ASSET DESCRIPTION: ${description}
    PERSPECTIVE: ${perspective} (Must strictly follow this angle)
    ART STYLE: ${style}
    
    REQUIREMENTS:
    1. Render a "Sprite Sheet": A clean grid of multiple frames of animation or variations of the described asset.
    2. Background: STARK PLAIN WHITE background (absolute #FFFFFF) to allow for easy transparency removal. DO NOT use gradients or shadows on the background.
    3. Ensure consistent lighting and proportions across all sprites in the sheet.
    4. Perspective must be accurate to ${perspective}.
    5. The art should feel high-quality, professional, and ready for game development.
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: { parts: [{ text: prompt }] },
            config: { 
                responseModalities: [Modality.IMAGE],
                imageConfig: { aspectRatio: '1:1' }
            },
        });

        const parts = response.candidates?.[0]?.content?.parts;
        if (parts) {
            for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                    return part.inlineData.data;
                }
            }
        }
        return null;
    } catch (error) {
        console.error("Game asset generation failed:", error);
        throw error;
    }
}

export async function generateRepoVisual(
  repoName: string, 
  fileTree: RepoFileTree[], 
  style: string, 
  type: RepoVisualType = 'flow',
  language: string = "English",
  orientation: RepoVisualOrientation = '1:1'
): Promise<string | null> {
  const ai = getAiClient();
  const limitedTree = fileTree.slice(0, 150).map(f => f.path).join(', ');
  
  let styleGuidelines = "";
  let dimensionPrompt = `Aspect Ratio: ${orientation}. `;
  let typeSpecificPrompt = "";

  // Expanded Style Base
  switch (style) {
      case "Minimalist Flat":
          styleGuidelines = `VISUAL THEME: Ultra-modern minimalist flat design. Solid geometric shapes, vibrant but limited color palette, no gradients or shadows.`;
          break;
      case "Retro Pixel Art":
          styleGuidelines = `VISUAL THEME: 16-bit retro pixel art. High contrast, distinct pixel grid, limited color palette (NES/SNES style).`;
          break;
      case "Geometric Abstract":
          styleGuidelines = `VISUAL THEME: Abstract geometric shapes. Focus on lines, circles, and polygons to create a symbolic representation. High-end modern art feel.`;
          break;
      case "Hand-Drawn Blueprint":
          styleGuidelines = `VISUAL THEME: Technical architectural blueprint. Dark blue background with white/light blue hand-drawn lines.`;
          break;
      case "Corporate Minimal":
          styleGuidelines = `VISUAL THEME: Clean, corporate, minimalist. White background, professional grays and navy.`;
          break;
      case "Neon Cyberpunk":
          styleGuidelines = `VISUAL THEME: Dark mode cyberpunk. Glowing neon pink, cyan, and violet. High-tech digital feel.`;
          break;
      case "Modern Data Flow":
          styleGuidelines = `VISUAL THEME: Solid light-colored professional background. Colorful flat vector style.`;
          break;
      case "Isometric 3D":
          styleGuidelines = `VISUAL THEME: Isometric 3D blocks and paths. Soft shadows, tactile surfaces.`;
          break;
      case "Retro Terminal":
          styleGuidelines = `VISUAL THEME: 1980s monochrome CRT computer terminal. Green or amber text on black.`;
          break;
      case "Glossy Glassmorphism":
          styleGuidelines = `VISUAL THEME: Translucent frosted glass layers. Vibrant background blurs, elegant white strokes.`;
          break;
      case "Skeuomorphic Glass":
          styleGuidelines = `VISUAL THEME: Early 2010s skeuomorphism. Heavy gradients, realistic glass, glossy surfaces, and deep shadows.`;
          break;
      case "Claymorphism":
          styleGuidelines = `VISUAL THEME: Soft 3D clay-like shapes. Pastel colors, large rounded corners, inner and outer soft shadows.`;
          break;
      case "Art Deco":
          styleGuidelines = `VISUAL THEME: 1920s Art Deco. Geometric patterns, gold leaf accents on black or navy backgrounds. Elegant and luxurious.`;
          break;
      case "Bauhaus":
          styleGuidelines = `VISUAL THEME: Bauhaus movement. Primary colors (red, blue, yellow), bold geometric shapes, and clean sans-serif typography.`;
          break;
      case "Japanese Zen":
          styleGuidelines = `VISUAL THEME: Japanese minimalist. Wabi-sabi aesthetic, natural wood textures, neutral tones, and lots of whitespace.`;
          break;
      case "Synthwave 80s":
          styleGuidelines = `VISUAL THEME: 80s Retrowave. Sunset gradients, wireframe grids, chrome text, and retro-futuristic vibes.`;
          break;
      case "Luxury Dark Gold":
          styleGuidelines = `VISUAL THEME: High-end luxury. Matte black background with polished gold thin-line accents. Sophisticated and elite.`;
          break;
      case "Acid Techno":
          styleGuidelines = `VISUAL THEME: Vibrant fluorescent greens and yellows. High contrast, distorted textures, and high-energy digital glitches.`;
          break;
      default:
          styleGuidelines = style && style !== "Custom" ? `VISUAL THEME: ${style}.` : `VISUAL THEME: Modern, professional tech aesthetic.`;
          break;
  }

  if (type === 'holographic') {
      styleGuidelines += ` Rendered as a Photorealistic 3D Projection. A glowing complex light-model floating in a dark futuristic lab.`;
      dimensionPrompt += `Isometric view with cinematic volumetric lighting.`;
      typeSpecificPrompt = `Create a 3D holographic data flow model for "${repoName}".`;
  } else if (type === 'icon') {
      styleGuidelines += ` Singular, striking, minimalist App Icon logo. High contrast. Center-aligned.`;
      dimensionPrompt = `Perfectly flat 2D icon. Square 1:1 composition. No text background.`;
      typeSpecificPrompt = `Design a professional App Icon for a project named "${repoName}". The icon should be abstract, iconic, and symbolic. NO TEXT inside the icon itself. Focus on a single central symbol.`;
  } else if (type === 'portfolio') {
      styleGuidelines += ` High-fidelity UI/UX software mockup. Professional marketing showcase.`;
      dimensionPrompt += `Cinematic perspective. Sharp UI elements.`;
      typeSpecificPrompt = `Create a STUNNING high-fidelity mockup of what the software app or website for "${repoName}" looks like. 
      Requirements:
      1. Show a beautiful, functional user interface (UI) running on a sleek modern device (like a laptop, phone, or monitor) or as a floating web layout.
      2. The UI should have navigation menus, dashboards, and data visualizations relevant to a software project.
      3. It should look like a professional Dribbble or Behance portfolio feature.
      4. Ensure the layout is clean, balanced, and premium.`;
  } else {
    // Default: flow
    dimensionPrompt += "Perspective: Clean 2D diagrammatic view straight-on.";
    typeSpecificPrompt = `Create a technical data flow diagram for "${repoName}". Map logical components and connections. Title must be in ${language}.`;
  }

  const prompt = `${typeSpecificPrompt}
  
  STRICT VISUAL STYLE:
  ${styleGuidelines}
  ${dimensionPrompt}
  - COLOR PALETTE: Cohesive with the ${styleGuidelines}.
  - LANGUAGE: Any text in the image MUST be in ${language}.
  
  Context: ${limitedTree.substring(0, 200)}...
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        responseModalities: [Modality.IMAGE],
        imageConfig: {
          aspectRatio: orientation,
        }
      },
    });

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          return part.inlineData.data;
        }
      }
    }
    return null;
  } catch (error) {
    console.error(`Gemini generation for ${type} failed:`, error);
    throw error;
  }
}

export async function askRepoQuestion(question: string, infographicBase64: string, fileTree: RepoFileTree[]): Promise<string> {
  const ai = getAiClient();
  const limitedTree = fileTree.slice(0, 300).map(f => f.path).join('\n');
  
  const prompt = `You are a senior software architect.
  Attached is an architectural mockup/diagram. Actual structure:
  ${limitedTree}
  Question: "${question}"
  Answer concisely.`;

  try {
    const response = await ai.models.generateContent({
       model: 'gemini-3-pro-preview',
       contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/png',
              data: infographicBase64
            }
          },
          { text: prompt }
        ]
      }
    });
    return response.text || "I couldn't generate an answer.";
  } catch (error) {
    console.error("Gemini Q&A failed:", error);
    throw error;
  }
}

export async function askNodeSpecificQuestion(
  nodeLabel: string, 
  question: string, 
  fileTree: RepoFileTree[]
): Promise<string> {
  const ai = getAiClient();
  const limitedTree = fileTree.slice(0, 300).map(f => f.path).join('\n');
  const prompt = `Architect analysis. Node: "${nodeLabel}".
  Structure:
  ${limitedTree}
  Question: "${question}"
  Answer concisely.`;

  try {
    const response = await ai.models.generateContent({
       model: 'gemini-3-pro-preview',
       contents: {
        parts: [{ text: prompt }]
      }
    });
    return response.text || "I couldn't generate an answer.";
  } catch (error) {
    console.error("Gemini Node Q&A failed:", error);
    throw error;
  }
}

export async function generateArticleInfographic(
  url: string, 
  style: string, 
  onProgress?: (stage: string) => void,
  language: string = "English"
): Promise<InfographicResult> {
    const ai = getAiClient();
    if (onProgress) onProgress("RESEARCHING & ANALYZING CONTENT...");
    
    let structuralSummary = "";
    let citations: Citation[] = [];

    try {
        const analysisPrompt = `Extract essential structure from: ${url} (TARGET: ${language}).`;

        const analysisResponse = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: analysisPrompt,
            config: { tools: [{ googleSearch: {} }] }
        });
        structuralSummary = analysisResponse.text || "";

        const chunks = analysisResponse.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (chunks) {
            chunks.forEach((chunk: any) => {
                if (chunk.web?.uri) {
                    citations.push({ uri: chunk.web.uri, title: chunk.web.title || "" });
                }
            });
            const uniqueCitations = new Map();
            citations.forEach(c => uniqueCitations.set(c.uri, c));
            citations = Array.from(uniqueCitations.values());
        }
    } catch (e) {
        structuralSummary = `Infographic for: ${url} in ${language}.`;
    }

    if (onProgress) onProgress("DESIGNING & RENDERING INFOGRAPHIC...");

    let styleGuidelines = "";
    switch (style) {
        case "Fun & Playful": styleGuidelines = `STYLE: Fun, playful 2D vector.`; break;
        case "Clean Minimalist": styleGuidelines = `STYLE: Ultra-minimalist.`; break;
        case "Dark Mode Tech": styleGuidelines = `STYLE: Dark mode technical.`; break;
        case "Modern Editorial": styleGuidelines = `STYLE: Modern editorial flat vector.`; break;
        default: styleGuidelines = style && style !== "Custom" ? `STYLE: ${style}.` : `STYLE: Modern editorial.`; break;
    }

    const imagePrompt = `Educational infographic plan: ${structuralSummary}.
    DESIGN: ${styleGuidelines}.
    - Language: ${language}.`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: { parts: [{ text: imagePrompt }] },
            config: { responseModalities: [Modality.IMAGE] },
        });

        let imageData = null;
        const parts = response.candidates?.[0]?.content?.parts;
        if (parts) {
            for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                    imageData = part.inlineData.data;
                    break;
                }
            }
        }
        return { imageData, citations };
    } catch (error) {
        console.error("Article infographic generation failed:", error);
        throw error;
    }
}

export async function editImageWithGemini(base64Data: string, mimeType: string, prompt: string): Promise<string | null> {
  const ai = getAiClient();
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType: mimeType } },
          { text: prompt },
        ],
      },
      config: { responseModalities: [Modality.IMAGE] },
    });
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          return part.inlineData.data;
        }
      }
    }
    return null;
  } catch (error) {
    console.error("Gemini image editing failed:", error);
    throw error;
  }
}
