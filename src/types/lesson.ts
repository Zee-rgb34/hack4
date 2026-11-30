export type SubjectCategory =
  | 'Auto-detect'
  | 'Mathematics'
  | 'Physics'
  | 'Chemistry'
  | 'Biology'
  | 'Geography'
  | 'History'
  | 'Computer Studies'
  | 'Economics'
  | 'Agriculture'
  | 'Environmental Science'
  | 'General Science'
  | 'Other';

export type VisualComponentType =
  | 'particles'
  | 'math'
  | 'process_flow'
  | 'orbital_astronomy'
  | 'circuit_energy'
  | 'network_cs'
  | 'timeline'
  | 'anatomy_diagram';

export interface InteractiveParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
  description?: string;
}

export interface ParticleSpecies {
  name: string;
  symbol: string;
  color: string;
  count: number;
  radius: number;
  behavior?: 'free' | 'lattice' | 'flow_right' | 'orbit_center';
}

export interface ParticlesConfig {
  mode: 'thermal' | 'diffusion' | 'reaction' | 'state_change';
  temperatureK: number; // default temperature in Kelvin (100 - 800)
  containerLabel?: string;
  showHeatSource?: boolean;
  hasMembrane?: boolean;
  species: ParticleSpecies[];
  reactionEquation?: string;
}

export interface MathConfig {
  mode: 'objects' | 'graph' | 'geometry';
  // For 'objects'
  operation?: 'add' | 'subtract' | 'multiply' | 'divide';
  leftValue?: number;
  rightValue?: number;
  objectLabel?: string;
  objectColor?: string;
  secondaryColor?: string;
  // For 'graph'
  functionType?: 'linear' | 'quadratic' | 'sine' | 'exponential';
  coeffA?: number;
  coeffB?: number;
  coeffC?: number;
  equationText?: string;
  // For 'geometry'
  shape?: 'right_triangle' | 'circle' | 'rectangle_area';
  paramA?: number;
  paramB?: number;
  formulaText?: string;
}

export interface ProcessNode {
  id: string;
  label: string;
  sublabel?: string;
  detail: string;
  x: number; // normalized 0..100
  y: number; // normalized 0..100
  color: string;
  icon:
    | 'sun'
    | 'cloud'
    | 'droplet'
    | 'leaf'
    | 'heart'
    | 'cell'
    | 'atom'
    | 'bolt'
    | 'globe'
    | 'factory'
    | 'mountain'
    | 'circle'
    | 'box';
}

export interface ProcessFlowLink {
  from: string;
  to: string;
  label?: string;
  color?: string;
  particleCount?: number;
  curved?: number; // -40 to 40 curve offset
}

export interface ProcessFlowConfig {
  title?: string;
  nodes: ProcessNode[];
  links: ProcessFlowLink[];
  flowSpeed?: number; // 0.5 to 3
}

export interface OrbitalBody {
  name: string;
  color: string;
  radius: number;
  orbitRadius: number; // normalized 10..44 (% of half-height)
  speed: number; // relative angular speed
  initialAngleDeg?: number;
  axialTiltDeg?: number;
  hasAtmosphere?: boolean;
  label?: string;
}

export interface OrbitalConfig {
  mode: 'planetary' | 'seasons' | 'bohr_atom' | 'moon_phases';
  centerLabel: string;
  centerColor: string;
  centerRadius: number;
  showLightRays?: boolean;
  showForceVectors?: boolean;
  bodies: OrbitalBody[];
}

export interface CircuitEnergyConfig {
  mode: 'circuit' | 'wave';
  // Circuit
  voltage?: number; // Volts (1 - 24)
  resistance?: number; // Ohms (1 - 20)
  switchClosed?: boolean;
  componentType?: 'bulb' | 'resistor' | 'motor';
  // Wave
  waveType?: 'transverse' | 'longitudinal';
  amplitude?: number; // 10 - 60
  frequency?: number; // 1 - 6
  waveLabel?: string;
}

export interface NetworkNode {
  id: string;
  label: string;
  role: 'client' | 'router' | 'dns' | 'server' | 'database' | 'switch';
  x: number; // 0..100
  y: number; // 0..100
  detail?: string;
}

export interface NetworkPacket {
  from: string;
  to: string;
  label: string;
  color: string;
  startProgress: number; // 0..0.9
  endProgress: number; // 0.1..1
}

export interface NetworkCSConfig {
  mode: 'network' | 'binary' | 'sorting';
  // network
  nodes?: NetworkNode[];
  packets?: NetworkPacket[];
  // binary
  decimalValue?: number;
  bitCount?: number;
  // sorting
  arrayValues?: number[];
  algorithmLabel?: string;
}

export interface TimelineEvent {
  year: string;
  title: string;
  summary: string;
  causeTag?: string;
  color?: string;
}

export interface TimelineConfig {
  eraTitle: string;
  events: TimelineEvent[];
  showCauseArrows?: boolean;
}

export interface DiagramHotspot {
  id: string;
  label: string;
  detail: string;
  x: number; // 0..100
  y: number; // 0..100
  color?: string;
}

export interface AnatomyDiagramConfig {
  template: 'heart' | 'leaf_photosynthesis' | 'cell' | 'earth_layers' | 'generic_diagram';
  rateMultiplier?: number;
  hotspots: DiagramHotspot[];
  caption?: string;
}

export type LearningLevel = 'beginner' | 'intermediate' | 'advanced';

export interface SceneLevelContent {
  shortExplanation: string;
  narration: string;
  keyTakeaway: string;
}

export interface VisualScene {
  id: string;
  sceneNumber: number;
  title: string;
  shortExplanation: string;
  narration: string;
  keyTakeaway: string;
  levelVariants?: Partial<Record<LearningLevel, SceneLevelContent>>;
  durationSec: number;
  componentType: VisualComponentType;
  isConceptualDiagram: boolean;
  simplificationNote?: string;
  interactiveParams?: InteractiveParam[];
  particles?: ParticlesConfig;
  math?: MathConfig;
  processFlow?: ProcessFlowConfig;
  orbital?: OrbitalConfig;
  circuitEnergy?: CircuitEnergyConfig;
  networkCs?: NetworkCSConfig;
  timeline?: TimelineConfig;
  anatomyDiagram?: AnatomyDiagramConfig;
}

export interface LearnerContext {
  country: string;
  region?: string;
  lays: number; // Learning-Adjusted Years of School
  year: number;
  tier: 'very_large' | 'large' | 'moderate' | 'small';
  tierLabel: string;
}

export interface CountryOption {
  name: string;
  code: string;
  lays: number;
  year: number;
}

export interface LessonPlan {
  id: string;
  question: string;
  title: string;
  detectedSubject: string;
  learningLevel: LearningLevel;
  learningObjective: string;
  overview: string;
  openingHook?: string;
  accuracyNote?: string;
  uncertaintyNote?: string;
  source: 'ai' | 'sample';
  learnerContext?: LearnerContext;
  createdAt: string;
  scenes: VisualScene[];
}

export interface FollowUpMessage {
  id: string;
  role: 'student' | 'teacher';
  text: string;
  suggestedVisualQuestion?: string;
  timestamp: string;
}
