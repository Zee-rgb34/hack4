import type { LearningLevel, LessonPlan, VisualComponentType, VisualScene } from '../types/lesson.ts';

const VALID_TYPES: VisualComponentType[] = [
  'particles',
  'math',
  'process_flow',
  'orbital_astronomy',
  'circuit_energy',
  'network_cs',
  'timeline',
  'anatomy_diagram',
];

function clamp(n: number, min: number, max: number, fallback: number): number {
  if (typeof n !== 'number' || Number.isNaN(n) || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function asNonEmptyString(val: unknown, fallback: string): string {
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  return fallback;
}

export function validateAndNormalizeLesson(
  raw: unknown,
  question: string,
  source: 'ai' | 'sample' = 'ai',
  learningLevel: LearningLevel = 'intermediate'
): { valid: true; lesson: LessonPlan } | { valid: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'Lesson payload is not an object.' };
  }

  const obj = raw as Record<string, unknown>;
  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  if (rawScenes.length === 0) {
    return { valid: false, reason: 'Lesson contains no scenes.' };
  }

  const scenes: VisualScene[] = [];

  for (let i = 0; i < rawScenes.length; i++) {
    const rs = rawScenes[i] as Record<string, unknown>;
    if (!rs || typeof rs !== 'object') continue;

    let componentType = rs.componentType as VisualComponentType;
    if (!VALID_TYPES.includes(componentType)) {
      componentType = 'process_flow';
    }

    const scene: VisualScene = {
      id: asNonEmptyString(rs.id, `scene-${i + 1}`),
      sceneNumber: i + 1,
      title: asNonEmptyString(rs.title, `Scene ${i + 1}`),
      shortExplanation: asNonEmptyString(
        rs.shortExplanation,
        'Visualizing the next stage of the concept.'
      ),
      narration: asNonEmptyString(
        rs.narration,
        asNonEmptyString(rs.shortExplanation, 'Observe how the elements interact in this step.')
      ),
      keyTakeaway: asNonEmptyString(rs.keyTakeaway, 'Each step builds toward the overall concept.'),
      durationSec: clamp(Number(rs.durationSec), 4, 16, 8),
      componentType,
      isConceptualDiagram: Boolean(rs.isConceptualDiagram),
      simplificationNote:
        typeof rs.simplificationNote === 'string' && rs.simplificationNote.trim()
          ? rs.simplificationNote.trim()
          : undefined,
      interactiveParams: Array.isArray(rs.interactiveParams)
        ? rs.interactiveParams
            .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
            .slice(0, 3)
            .map((p, idx) => {
              const min = clamp(Number(p.min), -1000, 10000, 0);
              const max = clamp(Number(p.max), min + 1, 100000, min + 100);
              const step = clamp(Number(p.step), 0.1, max - min, 1);
              const def = clamp(Number(p.defaultValue), min, max, (min + max) / 2);
              return {
                key: asNonEmptyString(p.key, `param_${idx}`),
                label: asNonEmptyString(p.label, 'Parameter'),
                min,
                max,
                step,
                defaultValue: def,
                unit: typeof p.unit === 'string' ? p.unit : '',
                description: typeof p.description === 'string' ? p.description : undefined,
              };
            })
        : undefined,
    };

    // Normalize per componentType and ensure matching payload exists so renderer never renders blank
    if (componentType === 'particles') {
      const p = (rs.particles && typeof rs.particles === 'object' ? rs.particles : {}) as Record<string, unknown>;
      const rawSpecies = Array.isArray(p.species) ? p.species : [];
      const species = rawSpecies
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 4)
        .map((s, idx) => ({
          name: asNonEmptyString(s.name, `Particle ${idx + 1}`),
          symbol: asNonEmptyString(s.symbol, 'P'),
          color: asNonEmptyString(s.color, idx === 0 ? '#38BDF8' : '#F59E0B'),
          count: Math.round(clamp(Number(s.count), 4, 48, 18)),
          radius: clamp(Number(s.radius), 4, 16, 8),
          behavior: (['free', 'lattice', 'flow_right', 'orbit_center'].includes(String(s.behavior))
            ? s.behavior
            : 'free') as 'free' | 'lattice' | 'flow_right' | 'orbit_center',
        }));

      scene.particles = {
        mode: (['thermal', 'diffusion', 'reaction', 'state_change'].includes(String(p.mode))
          ? p.mode
          : 'thermal') as 'thermal' | 'diffusion' | 'reaction' | 'state_change',
        temperatureK: clamp(Number(p.temperatureK), 50, 1200, 300),
        containerLabel: typeof p.containerLabel === 'string' ? p.containerLabel : undefined,
        showHeatSource: Boolean(p.showHeatSource),
        hasMembrane: Boolean(p.hasMembrane),
        reactionEquation: typeof p.reactionEquation === 'string' ? p.reactionEquation : undefined,
        species:
          species.length > 0
            ? species
            : [
                {
                  name: 'Molecules',
                  symbol: 'M',
                  color: '#38BDF8',
                  count: 20,
                  radius: 8,
                  behavior: 'free',
                },
              ],
      };
    } else if (componentType === 'math') {
      const m = (rs.math && typeof rs.math === 'object' ? rs.math : {}) as Record<string, unknown>;
      const mode = (['objects', 'graph', 'geometry'].includes(String(m.mode))
        ? m.mode
        : 'objects') as 'objects' | 'graph' | 'geometry';
      scene.math = {
        mode,
        operation: (['add', 'subtract', 'multiply', 'divide'].includes(String(m.operation))
          ? m.operation
          : 'add') as 'add' | 'subtract' | 'multiply' | 'divide',
        leftValue: clamp(Number(m.leftValue), 0, 20, 2),
        rightValue: clamp(Number(m.rightValue), 0, 20, 3),
        objectLabel: typeof m.objectLabel === 'string' ? m.objectLabel : 'Units',
        objectColor: asNonEmptyString(m.objectColor, '#38BDF8'),
        secondaryColor: asNonEmptyString(m.secondaryColor, '#F59E0B'),
        functionType: (['linear', 'quadratic', 'sine', 'exponential'].includes(String(m.functionType))
          ? m.functionType
          : 'quadratic') as 'linear' | 'quadratic' | 'sine' | 'exponential',
        coeffA: clamp(Number(m.coeffA), -5, 5, 1),
        coeffB: clamp(Number(m.coeffB), -8, 8, 0),
        coeffC: clamp(Number(m.coeffC), -8, 8, 0),
        equationText: typeof m.equationText === 'string' ? m.equationText : undefined,
        shape: (['right_triangle', 'circle', 'rectangle_area'].includes(String(m.shape))
          ? m.shape
          : 'right_triangle') as 'right_triangle' | 'circle' | 'rectangle_area',
        paramA: clamp(Number(m.paramA), 1, 15, 3),
        paramB: clamp(Number(m.paramB), 1, 15, 4),
        formulaText: typeof m.formulaText === 'string' ? m.formulaText : undefined,
      };
    } else if (componentType === 'process_flow') {
      const pf = (rs.processFlow && typeof rs.processFlow === 'object'
        ? rs.processFlow
        : {}) as Record<string, unknown>;
      const rawNodes = Array.isArray(pf.nodes) ? pf.nodes : [];
      const nodes = rawNodes
        .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
        .slice(0, 8)
        .map((n, idx) => ({
          id: asNonEmptyString(n.id, `node-${idx + 1}`),
          label: asNonEmptyString(n.label, `Stage ${idx + 1}`),
          sublabel: typeof n.sublabel === 'string' ? n.sublabel : undefined,
          detail: asNonEmptyString(n.detail, 'Key step in this process.'),
          x: clamp(Number(n.x), 12, 88, 20 + (idx % 3) * 30),
          y: clamp(Number(n.y), 16, 84, idx < 3 ? 35 : 70),
          color: asNonEmptyString(n.color, '#38BDF8'),
          icon: (['sun', 'cloud', 'droplet', 'leaf', 'heart', 'cell', 'atom', 'bolt', 'globe', 'factory', 'mountain', 'circle', 'box'].includes(
            String(n.icon)
          )
            ? n.icon
            : 'circle') as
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
            | 'box',
        }));

      const validIds = new Set(nodes.map((n) => n.id));
      const rawLinks = Array.isArray(pf.links) ? pf.links : [];
      const links = rawLinks
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .filter((l) => validIds.has(String(l.from)) && validIds.has(String(l.to)))
        .map((l) => ({
          from: String(l.from),
          to: String(l.to),
          label: typeof l.label === 'string' ? l.label : undefined,
          color: typeof l.color === 'string' ? l.color : '#38BDF8',
          particleCount: Math.round(clamp(Number(l.particleCount), 2, 10, 4)),
          curved: clamp(Number(l.curved), -45, 45, 12),
        }));

      if (nodes.length === 0) {
        return { valid: false, reason: `Scene ${i + 1} processFlow missing nodes.` };
      }

      scene.processFlow = {
        title: typeof pf.title === 'string' ? pf.title : scene.title,
        nodes,
        links,
        flowSpeed: clamp(Number(pf.flowSpeed), 0.3, 3, 1),
      };
    } else if (componentType === 'orbital_astronomy') {
      const orb = (rs.orbital && typeof rs.orbital === 'object' ? rs.orbital : {}) as Record<string, unknown>;
      const rawBodies = Array.isArray(orb.bodies) ? orb.bodies : [];
      const bodies = rawBodies
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .slice(0, 6)
        .map((b, idx) => ({
          name: asNonEmptyString(b.name, `Body ${idx + 1}`),
          color: asNonEmptyString(b.color, '#38BDF8'),
          radius: clamp(Number(b.radius), 5, 22, 12),
          orbitRadius: clamp(Number(b.orbitRadius), 14, 44, 24 + idx * 9),
          speed: clamp(Number(b.speed), 0.2, 4, 1),
          initialAngleDeg: clamp(Number(b.initialAngleDeg), 0, 360, idx * 60),
          axialTiltDeg: clamp(Number(b.axialTiltDeg), -45, 45, 0),
          hasAtmosphere: Boolean(b.hasAtmosphere),
          label: typeof b.label === 'string' ? b.label : undefined,
        }));

      scene.orbital = {
        mode: (['planetary', 'seasons', 'bohr_atom', 'moon_phases'].includes(String(orb.mode))
          ? orb.mode
          : 'planetary') as 'planetary' | 'seasons' | 'bohr_atom' | 'moon_phases',
        centerLabel: asNonEmptyString(orb.centerLabel, 'Sun'),
        centerColor: asNonEmptyString(orb.centerColor, '#FBBF24'),
        centerRadius: clamp(Number(orb.centerRadius), 14, 34, 24),
        showLightRays: Boolean(orb.showLightRays),
        showForceVectors: Boolean(orb.showForceVectors),
        bodies:
          bodies.length > 0
            ? bodies
            : [
                {
                  name: 'Earth',
                  color: '#38BDF8',
                  radius: 12,
                  orbitRadius: 32,
                  speed: 1,
                },
              ],
      };
    } else if (componentType === 'circuit_energy') {
      const ce = (rs.circuitEnergy && typeof rs.circuitEnergy === 'object'
        ? rs.circuitEnergy
        : {}) as Record<string, unknown>;
      scene.circuitEnergy = {
        mode: (['circuit', 'wave'].includes(String(ce.mode)) ? ce.mode : 'circuit') as 'circuit' | 'wave',
        voltage: clamp(Number(ce.voltage), 1, 24, 9),
        resistance: clamp(Number(ce.resistance), 1, 20, 4),
        switchClosed: ce.switchClosed !== false,
        componentType: (['bulb', 'resistor', 'motor'].includes(String(ce.componentType))
          ? ce.componentType
          : 'bulb') as 'bulb' | 'resistor' | 'motor',
        waveType: (['transverse', 'longitudinal'].includes(String(ce.waveType))
          ? ce.waveType
          : 'transverse') as 'transverse' | 'longitudinal',
        amplitude: clamp(Number(ce.amplitude), 10, 65, 36),
        frequency: clamp(Number(ce.frequency), 1, 6, 2),
        waveLabel: typeof ce.waveLabel === 'string' ? ce.waveLabel : undefined,
      };
    } else if (componentType === 'network_cs') {
      const nc = (rs.networkCs && typeof rs.networkCs === 'object'
        ? rs.networkCs
        : {}) as Record<string, unknown>;
      const mode = (['network', 'binary', 'sorting'].includes(String(nc.mode))
        ? nc.mode
        : 'network') as 'network' | 'binary' | 'sorting';

      const rawNodes = Array.isArray(nc.nodes) ? nc.nodes : [];
      const nodes = rawNodes
        .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
        .slice(0, 7)
        .map((n, idx) => ({
          id: asNonEmptyString(n.id, `n${idx + 1}`),
          label: asNonEmptyString(n.label, `Node ${idx + 1}`),
          role: (['client', 'router', 'dns', 'server', 'database', 'switch'].includes(String(n.role))
            ? n.role
            : 'router') as 'client' | 'router' | 'dns' | 'server' | 'database' | 'switch',
          x: clamp(Number(n.x), 12, 88, 18 + idx * 20),
          y: clamp(Number(n.y), 18, 82, 50),
          detail: typeof n.detail === 'string' ? n.detail : undefined,
        }));

      const nodeIds = new Set(nodes.map((n) => n.id));
      const rawPackets = Array.isArray(nc.packets) ? nc.packets : [];
      const packets = rawPackets
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .filter((p) => nodeIds.has(String(p.from)) && nodeIds.has(String(p.to)))
        .map((p, idx) => ({
          from: String(p.from),
          to: String(p.to),
          label: asNonEmptyString(p.label, 'DATA'),
          color: asNonEmptyString(p.color, '#38BDF8'),
          startProgress: clamp(Number(p.startProgress), 0, 0.85, idx * 0.2),
          endProgress: clamp(Number(p.endProgress), 0.15, 1, Math.min(1, idx * 0.2 + 0.35)),
        }));

      scene.networkCs = {
        mode,
        nodes:
          nodes.length > 0
            ? nodes
            : [
                { id: 'c', label: 'Client', role: 'client', x: 18, y: 50 },
                { id: 'r', label: 'Router', role: 'router', x: 50, y: 50 },
                { id: 's', label: 'Server', role: 'server', x: 82, y: 50 },
              ],
        packets,
        decimalValue: Math.round(clamp(Number(nc.decimalValue), 0, 255, 13)),
        bitCount: Math.round(clamp(Number(nc.bitCount), 4, 8, 8)),
        arrayValues: Array.isArray(nc.arrayValues)
          ? nc.arrayValues.map((v) => clamp(Number(v), 1, 99, 10)).slice(0, 8)
          : [42, 17, 68, 25, 53, 12],
        algorithmLabel: typeof nc.algorithmLabel === 'string' ? nc.algorithmLabel : undefined,
      };
    } else if (componentType === 'timeline') {
      const tl = (rs.timeline && typeof rs.timeline === 'object' ? rs.timeline : {}) as Record<string, unknown>;
      const rawEvents = Array.isArray(tl.events) ? tl.events : [];
      const events = rawEvents
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .slice(0, 6)
        .map((e, idx) => ({
          year: asNonEmptyString(e.year, `Step ${idx + 1}`),
          title: asNonEmptyString(e.title, `Milestone ${idx + 1}`),
          summary: asNonEmptyString(e.summary, 'Key historical or sequential event.'),
          causeTag: typeof e.causeTag === 'string' ? e.causeTag : undefined,
          color: asNonEmptyString(e.color, '#38BDF8'),
        }));

      if (events.length === 0) {
        return { valid: false, reason: `Scene ${i + 1} timeline missing events.` };
      }

      scene.timeline = {
        eraTitle: asNonEmptyString(tl.eraTitle, scene.title),
        events,
        showCauseArrows: tl.showCauseArrows !== false,
      };
    } else if (componentType === 'anatomy_diagram') {
      const ad = (rs.anatomyDiagram && typeof rs.anatomyDiagram === 'object'
        ? rs.anatomyDiagram
        : {}) as Record<string, unknown>;
      const rawHotspots = Array.isArray(ad.hotspots) ? ad.hotspots : [];
      const hotspots = rawHotspots
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .slice(0, 8)
        .map((h, idx) => ({
          id: asNonEmptyString(h.id, `part-${idx + 1}`),
          label: asNonEmptyString(h.label, `Part ${idx + 1}`),
          detail: asNonEmptyString(h.detail, 'Key functional structure.'),
          x: clamp(Number(h.x), 10, 90, 25 + (idx % 3) * 25),
          y: clamp(Number(h.y), 14, 86, 30 + Math.floor(idx / 3) * 35),
          color: asNonEmptyString(h.color, '#38BDF8'),
        }));

      scene.anatomyDiagram = {
        template: (['heart', 'leaf_photosynthesis', 'cell', 'earth_layers', 'generic_diagram'].includes(
          String(ad.template)
        )
          ? ad.template
          : 'generic_diagram') as
          | 'heart'
          | 'leaf_photosynthesis'
          | 'cell'
          | 'earth_layers'
          | 'generic_diagram',
        rateMultiplier: clamp(Number(ad.rateMultiplier), 0.4, 2.5, 1),
        hotspots,
        caption: typeof ad.caption === 'string' ? ad.caption : undefined,
      };
    }

    if (rs.levelVariants && typeof rs.levelVariants === 'object') {
      const rawVariants = rs.levelVariants as Record<string, unknown>;
      const variantLevels = ['beginner', 'intermediate', 'advanced'] as const;
      scene.levelVariants = {};
      for (const level of variantLevels) {
        const rawVariant =
          rawVariants[level] && typeof rawVariants[level] === 'object'
            ? (rawVariants[level] as Record<string, unknown>)
            : null;
        const fallbackNarration = scene.narration;
        scene.levelVariants[level] = {
          shortExplanation: asNonEmptyString(
            rawVariant?.shortExplanation,
            scene.shortExplanation
          ),
          narration: asNonEmptyString(rawVariant?.narration, fallbackNarration),
          keyTakeaway: asNonEmptyString(rawVariant?.keyTakeaway, scene.keyTakeaway),
        };
      }

      const distinctNarrations = new Set(
        variantLevels.map((level) => scene.levelVariants?.[level]?.narration.trim())
      );
      if (distinctNarrations.size < 2) {
        scene.levelVariants = undefined;
      }
    }
    scenes.push(scene);
  }

  if (scenes.length === 0) {
    return { valid: false, reason: 'No valid scenes remained after validation.' };
  }

  const normalizedLevel: LearningLevel =
    obj.learningLevel === 'beginner' ||
    obj.learningLevel === 'intermediate' ||
    obj.learningLevel === 'advanced'
      ? obj.learningLevel
      : learningLevel;

  const lesson: LessonPlan = {
    id: `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    question: question.trim(),
    title: asNonEmptyString(obj.title, question.trim()),
    detectedSubject: asNonEmptyString(obj.detectedSubject, 'General Science'),
    learningLevel: normalizedLevel,
    learningObjective: asNonEmptyString(
      obj.learningObjective,
      'Understand the core mechanism and cause-and-effect relationships of this concept.'
    ),
    overview: asNonEmptyString(
      obj.overview,
      'Follow each animated scene to see how the parts of this system interact.'
    ),
    openingHook:
      typeof obj.openingHook === 'string' && obj.openingHook.trim()
        ? obj.openingHook.trim()
        : undefined,
    accuracyNote:
      typeof obj.accuracyNote === 'string' && obj.accuracyNote.trim()
        ? obj.accuracyNote.trim()
        : undefined,
    uncertaintyNote:
      typeof obj.uncertaintyNote === 'string' && obj.uncertaintyNote.trim()
        ? obj.uncertaintyNote.trim()
        : undefined,
    source,
    createdAt: new Date().toISOString(),
    scenes,
  };

  return { valid: true, lesson };
}
