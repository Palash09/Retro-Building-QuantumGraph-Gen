import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI } from '@google/genai';
import * as d3 from 'd3';
import { 
  Network, 
  Cpu, 
  Layers, 
  Box, 
  MapPin, 
  ArrowRight, 
  Activity,
  AlertCircle,
  CheckCircle2,
  Share2,
  Download,
  FileJson,
  Info,
  Image as ImageIcon,
  Upload,
  X,
  FileText,
  PlusCircle
} from 'lucide-react';

// --- Types ---

interface Node {
  id: string;
  label: string;
  type: 'Site' | 'Building' | 'Floor' | 'Zone' | 'Equipment' | 'Point';
  details?: string;
  // D3 Simulation properties
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

interface Link {
  source: string | Node;
  target: string | Node;
  relationship: 'contains' | 'feeds' | 'controls' | 'monitors';
  details?: string; // Reasoning for the link
}

interface GraphData {
  nodes: Node[];
  links: Link[];
}

// --- Constants ---

const INITIAL_DATA = `Site: HQ_Campus
Building: Main_Office
Floor: Level_01
AHU-1 (Feeds VAVs on L1)
VAV-101 (Zone: Conference Room A)
VAV-102 (Zone: Open Office North)
Floor: Level_02
AHU-2
VAV-201 (Zone: Executive Suite)`;

const NODE_COLORS = {
  Site: '#8b5cf6',      // Violet
  Building: '#3b82f6',  // Blue
  Floor: '#06b6d4',     // Cyan
  Zone: '#10b981',      // Emerald
  Equipment: '#f59e0b', // Amber
  Point: '#ef4444'      // Red
};

// --- Components ---

const GraphVisualizer = ({ data }: { data: GraphData }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [hoveredInfo, setHoveredInfo] = useState<{
    type: 'node' | 'link' | 'none';
    label: string;
    details: string;
  }>({ type: 'none', label: '', details: '' });

  useEffect(() => {
    if (!data.nodes.length || !svgRef.current || !wrapperRef.current) return;

    // Clear previous render
    d3.select(svgRef.current).selectAll("*").remove();

    const width = wrapperRef.current.clientWidth;
    const height = wrapperRef.current.clientHeight;

    // Create a deep copy of data for D3 to mutate
    // We strictly type source/target as strings initially, D3 will replace them with Node objects
    const nodes = data.nodes.map(d => ({ ...d }));
    const links = data.links.map(d => ({ ...d }));

    const svg = d3.select(svgRef.current)
      .attr("viewBox", [0, 0, width, height])
      .attr("style", "max-width: 100%; height: auto;");

    // Simulation Setup
    const simulation = d3.forceSimulation(nodes as any)
      .force("link", d3.forceLink(links).id((d: any) => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-400))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide().radius(40));

    // Render Links Group
    const linkGroup = svg.append("g");

    // Visible Links (Thin)
    const linkVisual = linkGroup.selectAll("line.visual")
      .data(links)
      .join("line")
      .attr("class", "visual")
      .attr("stroke", "#475569")
      .attr("stroke-opacity", 0.6)
      .attr("stroke-width", 1.5);

    // Hit Area Links (Thick, Transparent) for easier hovering
    const linkHit = linkGroup.selectAll("line.hit")
      .data(links)
      .join("line")
      .attr("class", "hit cursor-pointer")
      .attr("stroke", "transparent")
      .attr("stroke-width", 10)
      .on("mouseover", (event, d: any) => {
        // Find the visual link that shares the same data object
        linkVisual.filter((l: any) => l === d)
          .attr("stroke", "#60a5fa")
          .attr("stroke-opacity", 1)
          .attr("stroke-width", 2.5);
        
        setHoveredInfo({
          type: 'link',
          label: `${d.relationship.toUpperCase()}`,
          details: d.details || 'No specific reasoning provided.'
        });
      })
      .on("mouseout", (event, d: any) => {
        // Reset the specific visual link
        linkVisual.filter((l: any) => l === d)
          .attr("stroke", "#475569")
          .attr("stroke-opacity", 0.6)
          .attr("stroke-width", 1.5);
        
        setHoveredInfo({ type: 'none', label: '', details: '' });
      });

    // Render Nodes (Groups)
    const node = svg.append("g")
      .selectAll("g")
      .data(nodes)
      .join("g")
      .attr("class", "cursor-grab active:cursor-grabbing")
      .call(d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended) as any)
      .on("mouseover", (event, d: any) => {
        setHoveredInfo({
          type: 'node',
          label: d.label,
          details: `${d.type}${d.details ? ` - ${d.details}` : ''}`
        });
      })
      .on("mouseout", () => {
        setHoveredInfo({ type: 'none', label: '', details: '' });
      });

    // Node Circles
    node.append("circle")
      .attr("r", (d: any) => d.type === 'Site' ? 14 : d.type === 'Building' ? 12 : 8)
      .attr("fill", (d: any) => NODE_COLORS[d.type as keyof typeof NODE_COLORS] || '#94a3b8')
      .attr("stroke", "#0f172a")
      .attr("stroke-width", 2);

    // Node Labels
    node.append("text")
      .text((d: any) => d.label)
      .attr("x", 16)
      .attr("y", 4)
      .attr("fill", "#e2e8f0")
      .style("font-size", "11px")
      .style("font-family", "Inter, sans-serif")
      .style("font-weight", "500")
      .style("pointer-events", "none")
      .style("text-shadow", "0 1px 2px rgba(0,0,0,0.8)");

    // Simulation Tick
    simulation.on("tick", () => {
      // Update both visual and hit lines
      [linkVisual, linkHit].forEach(selection => {
        selection
          .attr("x1", (d: any) => d.source.x)
          .attr("y1", (d: any) => d.source.y)
          .attr("x2", (d: any) => d.target.x)
          .attr("y2", (d: any) => d.target.y);
      });

      node
        .attr("transform", (d: any) => `translate(${d.x},${d.y})`);
    });

    // Drag Functions
    function dragstarted(event: any, d: any) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    }

    function dragged(event: any, d: any) {
      d.fx = event.x;
      d.fy = event.y;
    }

    function dragended(event: any, d: any) {
      if (!event.active) simulation.alphaTarget(0);
      d.fx = null;
      d.fy = null;
    }

  }, [data]);

  return (
    <div ref={wrapperRef} className="w-full h-full bg-slate-900 rounded-lg overflow-hidden border border-slate-700 shadow-inner relative group">
      <svg ref={svgRef} className="w-full h-full block" preserveAspectRatio="xMidYMid slice"></svg>
      
      {/* Legend - Top Right */}
      <div className="absolute top-4 right-4 bg-slate-900/90 p-3 rounded-lg border border-slate-700 text-xs shadow-xl backdrop-blur-md z-10 pointer-events-none transition-opacity duration-300">
        <h4 className="font-semibold text-slate-300 mb-2 uppercase tracking-wider text-[10px]">Ontology</h4>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full shadow-sm" style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}40` }}></span>
              <span className="text-slate-400 font-medium">{type}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Dynamic Info Panel - Bottom Left */}
      <div className={`absolute bottom-4 left-4 right-4 md:right-auto md:max-w-md transition-all duration-300 transform ${hoveredInfo.type !== 'none' ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-60'}`}>
        <div className="bg-slate-800/95 border border-slate-600 p-3 rounded-lg shadow-2xl backdrop-blur-md flex items-start gap-3">
          <div className={`mt-0.5 p-1.5 rounded-md shrink-0 ${hoveredInfo.type === 'link' ? 'bg-blue-500/20 text-blue-400' : hoveredInfo.type === 'node' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
             {hoveredInfo.type === 'link' ? <ArrowRight className="w-4 h-4" /> : hoveredInfo.type === 'node' ? <Box className="w-4 h-4" /> : <Info className="w-4 h-4" />}
          </div>
          <div>
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wide mb-0.5">
              {hoveredInfo.type === 'none' ? 'Interaction Guide' : hoveredInfo.label}
            </div>
            <div className="text-sm text-slate-400 leading-snug">
              {hoveredInfo.type === 'none' 
                ? 'Hover over nodes to see details or connection lines to see AI reasoning.' 
                : hoveredInfo.details}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const App = () => {
  const [activeTab, setActiveTab] = useState<'text' | 'blueprint'>('text');
  const [inputText, setInputText] = useState(INITIAL_DATA);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [graphData, setGraphData] = useState<GraphData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Initialize API Key safely
  const apiKey = useMemo(() => process.env.API_KEY || "", []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = async () => {
    if (!apiKey) {
      setError("API Key not found in environment.");
      return;
    }
    
    setIsProcessing(true);
    setError(null);

    try {
      const ai = new GoogleGenAI({ apiKey });
      let modelName = '';
      let promptText = '';
      let parts: any[] = [];

      // Response Schema is the same for both inputs to ensure graph compatibility
      const responseSchema = {
        type: "OBJECT" as any,
        properties: {
          nodes: {
            type: "ARRAY" as any,
            items: {
              type: "OBJECT" as any,
              properties: {
                id: { type: "STRING" as any },
                label: { type: "STRING" as any },
                type: { type: "STRING" as any, enum: ["Site", "Building", "Floor", "Zone", "Equipment", "Point"] },
                details: { type: "STRING" as any, description: "Additional context about this node" }
              },
              required: ["id", "label", "type"]
            }
          },
          links: {
            type: "ARRAY" as any,
            items: {
              type: "OBJECT" as any,
              properties: {
                source: { type: "STRING" as any },
                target: { type: "STRING" as any },
                relationship: { type: "STRING" as any, enum: ["contains", "feeds", "controls", "monitors"] },
                details: { type: "STRING" as any, description: "Explanation for why this relationship was inferred." }
              },
              required: ["source", "target", "relationship", "details"]
            }
          }
        },
        required: ["nodes", "links"]
      };

      if (activeTab === 'text') {
        modelName = 'gemini-3-pro-preview';
        promptText = `
          You are an expert Building Automation and Digital Twin Engineer. 
          Your task is to parse a raw, unstructured list of building equipment and spaces into a strictly structured JSON graph.
          
          The graph must follow this hierarchical topology (The "Quantum" or "Brick" standard):
          Site -> Building -> Floor -> Zone -> Equipment -> Point(optional)

          Rules:
          1. Infer relationships. If "VAV-101" is listed under "Floor 1", connect them. If "AHU-1" likely feeds "VAV-101" based on standard HVAC logic or context, connect them.
          2. Link Relationships allowed: "contains" (structural), "feeds" (mechanical), "controls", "monitors".
          3. CRITICAL: For every link, provide a 'details' string explaining WHY you inferred this relationship.
          
          Input Data:
          ${inputText}
        `;
        parts = [{ text: promptText }];

      } else if (activeTab === 'blueprint') {
        if (!selectedImage) throw new Error("No image selected");
        
        // Extract base64 data (remove prefix)
        const base64Data = selectedImage.split(',')[1];
        
        modelName = 'gemini-2.5-flash'; // Using Flash for Vision as per request
        promptText = `
          Analyze this mechanical floor plan / blueprint.
          Identify all room labels (Zones) and equipment tags (Equipment).
          
          Task:
          1. Extract all entities as nodes (Zones, Equipment).
          2. Visually infer relationships:
             - If an Equipment tag (e.g., "VAV-12") is visually located inside a Room/Zone boundary, create a 'contains' relationship.
             - If ductwork lines connect an AHU to a VAV or a VAV to a Diffuser, create a 'feeds' relationship.
          3. CRITICAL: In the 'details' field for links, specify "Visually located inside..." or "Connected via duct line...".
          
          Return a valid JSON graph structure.
        `;
        
        parts = [
          { inlineData: { mimeType: 'image/png', data: base64Data } },
          { text: promptText }
        ];
      }

      const response = await ai.models.generateContent({
        model: modelName,
        contents: { parts: parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: responseSchema
        }
      });

      const jsonText = response.text;
      if (!jsonText) throw new Error("No response from AI");

      const cleanJson = jsonText.replace(/```json|```/g, '').trim();
      const newData = JSON.parse(cleanJson) as GraphData;

      // MERGE LOGIC: Combine new data with existing data if available
      setGraphData(prevData => {
        if (!prevData) return newData;
        
        // Map to prevent duplicates
        const nodeMap = new Map(prevData.nodes.map(n => [n.id, n]));
        const linkSet = new Set(prevData.links.map(l => {
           const s = typeof l.source === 'object' ? (l.source as Node).id : l.source;
           const t = typeof l.target === 'object' ? (l.target as Node).id : l.target;
           return `${s}-${t}-${l.relationship}`;
        }));

        let nodesAdded = 0;
        let linksAdded = 0;

        // Add New Nodes
        newData.nodes.forEach(n => {
            if (!nodeMap.has(n.id)) {
                nodeMap.set(n.id, n);
                nodesAdded++;
            }
        });

        // Add New Links
        const mergedLinks = [...prevData.links];
        newData.links.forEach(l => {
            const key = `${l.source}-${l.target}-${l.relationship}`;
            if (!linkSet.has(key)) {
                mergedLinks.push(l);
                linksAdded++;
            }
        });

        console.log(`Merged Graph: Added ${nodesAdded} nodes and ${linksAdded} links.`);
        
        return {
            nodes: Array.from(nodeMap.values()),
            links: mergedLinks
        };
      });

    } catch (err) {
      console.error(err);
      setError("Failed to generate Digital Twin. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!graphData) return;
    const jsonString = JSON.stringify(graphData, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "quantum_model.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="h-16 border-b border-slate-700 bg-slate-800 flex items-center px-6 justify-between shrink-0 z-20 relative shadow-md">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-blue-600 to-blue-700 p-2 rounded-lg shadow-lg shadow-blue-900/50">
            <Share2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight">Quantum Onramp</h1>
            <p className="text-xs text-slate-400 font-medium">Digital Twin Ingestion Tool</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-400 bg-slate-900/50 py-1.5 px-3 rounded-full border border-slate-700/50">
           <span className="flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5 text-blue-400"/> Gemini 3 / 2.5 Flash</span>
           <span className="w-px h-3 bg-slate-700"></span>
           <span className="flex items-center gap-1.5"><Network className="w-3.5 h-3.5 text-emerald-400"/> D3 Force</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        
        {/* Left Panel: Input */}
        <div className="w-1/3 min-w-[380px] border-r border-slate-700 flex flex-col bg-slate-900/50 z-10 transition-all">
          
          {/* Tabs */}
          <div className="flex border-b border-slate-700 bg-slate-800/50">
             <button 
               onClick={() => setActiveTab('text')}
               className={`flex-1 py-3 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-2 border-b-2 transition-colors ${activeTab === 'text' ? 'border-blue-500 text-blue-400 bg-slate-800' : 'border-transparent text-slate-500 hover:text-slate-300'}`}
             >
                <FileText className="w-4 h-4" /> Text Input
             </button>
             <button 
               onClick={() => setActiveTab('blueprint')}
               className={`flex-1 py-3 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-2 border-b-2 transition-colors ${activeTab === 'blueprint' ? 'border-blue-500 text-blue-400 bg-slate-800' : 'border-transparent text-slate-500 hover:text-slate-300'}`}
             >
                <ImageIcon className="w-4 h-4" /> Blueprint Input
             </button>
          </div>

          <div className="p-4 flex-1 flex flex-col gap-4 overflow-y-auto">
            
            {activeTab === 'text' ? (
                <div className="bg-slate-800 rounded-lg p-1 border border-slate-700 shadow-sm animate-fade-in">
                  <div className="px-3 py-2 border-b border-slate-700/50 flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">Messy Input Data</label>
                    <span className="text-[10px] text-slate-500 font-mono bg-slate-900 px-1.5 py-0.5 rounded border border-slate-700/50">CSV / RAW</span>
                  </div>
                  <textarea 
                    className="w-full h-64 bg-slate-900 text-sm text-slate-300 p-3 focus:outline-none font-mono resize-none leading-relaxed placeholder:text-slate-600"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Paste your equipment list here..."
                    spellCheck={false}
                  />
                </div>
            ) : (
                <div className="bg-slate-800 rounded-lg p-1 border border-slate-700 shadow-sm animate-fade-in h-64 flex flex-col">
                  <div className="px-3 py-2 border-b border-slate-700/50 flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">Optical Topology</label>
                    <span className="text-[10px] text-slate-500 font-mono bg-slate-900 px-1.5 py-0.5 rounded border border-slate-700/50">IMG / PDF</span>
                  </div>
                  <div className="flex-1 bg-slate-900 relative group overflow-hidden flex items-center justify-center">
                    {selectedImage ? (
                        <>
                          <img src={selectedImage} alt="Blueprint" className="w-full h-full object-contain opacity-80" />
                          <button 
                            onClick={() => setSelectedImage(null)}
                            className="absolute top-2 right-2 bg-slate-900/80 p-1 rounded-full text-slate-400 hover:text-white border border-slate-700 hover:bg-red-900/50 hover:border-red-800 transition-all"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                    ) : (
                        <label className="flex flex-col items-center justify-center gap-3 cursor-pointer p-6 text-center hover:bg-slate-800/50 transition-colors w-full h-full">
                           <div className="bg-slate-800 p-3 rounded-full border border-dashed border-slate-600">
                             <Upload className="w-6 h-6 text-slate-400" />
                           </div>
                           <div>
                             <p className="text-sm font-medium text-slate-300">Drop blueprint snippet</p>
                             <p className="text-xs text-slate-500 mt-1">PNG, JPG or WEBP</p>
                           </div>
                           <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                        </label>
                    )}
                  </div>
                </div>
            )}

            <button 
              onClick={handleGenerate}
              disabled={isProcessing || (activeTab === 'blueprint' && !selectedImage)}
              className={`
                w-full py-3 px-4 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-all duration-200
                ${isProcessing || (activeTab === 'blueprint' && !selectedImage)
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700' 
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/30 active:scale-[0.98] border border-blue-500 hover:border-blue-400'
                }
              `}
            >
              {isProcessing ? (
                <>
                  <Activity className="w-4 h-4 animate-spin" />
                  {activeTab === 'text' ? 'Reasoning on Text...' : 'Analyzing Blueprint...'}
                </>
              ) : (
                <>
                  {activeTab === 'text' ? <Network className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                  {graphData ? 'Merge & Update Twin' : 'Generate Digital Twin'}
                </>
              )}
            </button>

            {error && (
              <div className="p-3 bg-red-900/20 border border-red-800/50 rounded-lg text-red-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {graphData && (
               <div className="bg-slate-800 rounded-lg p-1 border border-slate-700 flex-1 overflow-hidden flex flex-col shadow-sm">
                  <div className="px-3 py-2 border-b border-slate-700/50 flex items-center justify-between bg-slate-800">
                    <span className="text-xs font-bold text-slate-300 uppercase tracking-wide">Generated JSON</span>
                    <span className="text-[10px] text-emerald-400 font-medium flex items-center gap-1 bg-emerald-950/30 px-1.5 py-0.5 rounded border border-emerald-900/50">
                      <CheckCircle2 className="w-3 h-3" /> Valid Quantum
                    </span>
                  </div>
                  <div className="relative flex-1 overflow-hidden bg-slate-950 group">
                    <pre className="absolute inset-0 overflow-auto text-[10px] font-mono text-slate-400 p-3 leading-loose selection:bg-blue-900/50">
                        {JSON.stringify(graphData, null, 2)}
                    </pre>
                  </div>
                  
                  {/* Action Bar for Exporting */}
                  <div className="p-2 border-t border-slate-700 bg-slate-800 flex gap-2">
                    <button 
                        onClick={handleDownload}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 px-3 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-900/20"
                    >
                        <Download className="w-3.5 h-3.5" />
                        Export .JSON
                    </button>
                    <button 
                        className="bg-slate-700 hover:bg-slate-600 text-slate-300 py-2 px-3 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                        onClick={() => navigator.clipboard.writeText(JSON.stringify(graphData, null, 2))}
                    >
                        <FileJson className="w-3.5 h-3.5" />
                        Copy
                    </button>
                  </div>
               </div>
            )}
          </div>
        </div>

        {/* Right Panel: Visualization */}
        <div className="flex-1 bg-slate-950 p-4 flex flex-col relative overflow-hidden">
          <div className="absolute top-6 left-6 z-10 pointer-events-none opacity-50">
             <div className="w-64 h-64 bg-blue-900/20 rounded-full blur-3xl absolute -top-20 -left-20"></div>
          </div>
          
          <div className="absolute top-6 left-6 z-10 pointer-events-none">
            <h2 className="text-xl font-light text-white mb-1 flex items-center gap-2">
              Spatial Graph
            </h2>
            <p className="text-sm text-slate-500">Physics-based topology visualization</p>
          </div>
          
          {graphData ? (
             <GraphVisualizer data={graphData} />
          ) : (
            <div className="w-full h-full rounded-xl border-2 border-dashed border-slate-800/50 flex flex-col items-center justify-center text-slate-600 gap-6 bg-slate-900/20">
              <div className="relative">
                <div className="absolute inset-0 bg-blue-500/20 blur-xl rounded-full"></div>
                <Box className="w-16 h-16 opacity-40 relative z-10" />
              </div>
              <div className="text-center max-w-sm px-6">
                <p className="text-lg font-medium text-slate-400 mb-2">Ready to Visualize</p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  The AI is waiting for input. Paste your raw equipment list or upload a blueprint on the left to automatically map the topological relationships.
                </p>
              </div>
            </div>
          )}
        </div>

      </main>
    </div>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);