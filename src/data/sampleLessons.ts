import type { LessonPlan } from '../types/lesson.ts';

export const SAMPLE_LESSONS: LessonPlan[] = [
  {
    id: 'sample-physics-heat-molecules',
    question: 'How heat affects the movement of molecules',
    title: 'How Heat Drives Molecular Motion',
    detectedSubject: 'Physics',
    learningLevel: 'intermediate',
    learningObjective:
      'Observe how increasing thermal energy increases the average kinetic energy and speed of molecules across states of matter.',
    overview:
      'Temperature is a measure of the average kinetic energy of particles. As heat is added, molecules vibrate faster, break rigid bonds, and collide more energetically.',
    accuracyNote:
      'Particle sizes and distances are enlarged for visibility; in real matter, intermolecular forces and quantum effects also influence phase transitions.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'heat-scene-1',
        sceneNumber: 1,
        title: 'Cold State: Tightly Packed Lattice Vibration',
        shortExplanation: 'At low temperatures, molecules stay locked in place and only vibrate gently.',
        narration:
          'When a substance is cold (around 150 K), its molecules have low kinetic energy. Attractive forces hold them in an organized lattice where they vibrate around fixed positions rather than flying freely.',
        keyTakeaway: 'Lower temperature means slower average molecular motion.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Imagine tiny water buddies shivering close together in neat rows because it is freezing cold.',
            narration:
              'Picture twenty tiny water buddies standing shoulder-to-shoulder on a chilly morning. Because they have very little warmth, they only shiver gently in their spots while holding hands tightly. Scientists call those tiny building blocks molecules, and that neat grid is called a solid lattice.',
            keyTakeaway: 'When matter is cold, its tiny particles huddle close and only wiggle in place.',
          },
          intermediate: {
            shortExplanation: 'At low temperatures, molecules stay locked in place and only vibrate gently.',
            narration:
              'When a substance is cold, around 150 Kelvin, its molecules have very little energy of motion. Attractive forces between neighboring particles hold them in fixed positions like an organized grid, so they vibrate back and forth without sliding past one another. That is why solid ice keeps its rigid shape.',
            keyTakeaway: 'Lower temperature means slower average molecular motion and stronger hold on fixed positions.',
          },
          advanced: {
            shortExplanation: 'Low thermal energy keeps average kinetic energy below intermolecular binding thresholds.',
            narration:
              'At 150 Kelvin, the average kinetic energy—energy of motion—of each water molecule is smaller than the attractive forces pulling neighboring molecules together. As a result, the molecules remain trapped in potential energy wells inside a crystalline lattice, oscillating around equilibrium points rather than translating freely.',
            keyTakeaway: 'Solids persist when intermolecular attractions exceed thermal kinetic energy.',
          },
        },
        durationSec: 8,
        componentType: 'particles',
        isConceptualDiagram: false,
        simplificationNote: 'Lattice bonds are shown schematically as faint springs.',
        interactiveParams: [
          {
            key: 'temperatureK',
            label: 'Temperature',
            min: 100,
            max: 650,
            step: 10,
            defaultValue: 150,
            unit: 'K',
            description: 'Adjust temperature to watch kinetic speed change in real time.',
          },
        ],
        particles: {
          mode: 'thermal',
          temperatureK: 150,
          containerLabel: 'Insulated Chamber',
          showHeatSource: false,
          species: [
            {
              name: 'Water Molecules',
              symbol: 'H2O',
              color: '#38BDF8',
              count: 20,
              radius: 9,
              behavior: 'lattice',
            },
          ],
        },
      },
      {
        id: 'heat-scene-2',
        sceneNumber: 2,
        title: 'Adding Heat: Breaking Rigid Bonds',
        shortExplanation: 'Thermal energy transfers into the molecules, letting them slide past each other.',
        narration:
          'As heat enters from below, molecules absorb thermal energy and convert it into faster motion. Their vibrations grow strong enough to overcome rigid lattice positions, allowing them to flow and collide.',
        keyTakeaway: 'Heat energy increases kinetic energy, enabling phase change.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Warmth wakes the tiny buddies up so they let go of rigid rows and dance around one another.',
            narration:
              'Now imagine lighting a warm stove under the room! As warmth flows in, our tiny particles feel energized and start wiggling so hard they let go of their tight grip and glide past their neighbors like people mingling at a market. This warmth-powered motion is what turns solid ice into flowing liquid water.',
            keyTakeaway: 'Adding warmth gives particles enough energy to break free from stiff rows and flow.',
          },
          intermediate: {
            shortExplanation: 'Thermal energy transfers into the molecules, letting them slide past each other.',
            narration:
              'When heat enters from the base of the container, molecules absorb that thermal energy and convert it into faster movement. Once their vibrations become vigorous enough to overcome the rigid forces locking them in place, the solid melts into a liquid where particles can flow and slide past one another.',
            keyTakeaway: 'Heat energy increases particle motion enough to trigger melting from solid to liquid.',
          },
          advanced: {
            shortExplanation: 'Added thermal energy disrupts rigid lattice bonds, increasing translational mobility.',
            narration:
              'As thermal energy transfers into the system, vibrational amplitude rises until molecules overcome the hydrogen bonds holding the fixed lattice geometry. Instead of staying localized, particles gain translational degrees of freedom—moving across the container while remaining close enough to interact continuously as a liquid.',
            keyTakeaway: 'Phase transitions occur when added energy overcomes localized intermolecular forces.',
          },
        },
        durationSec: 8,
        componentType: 'particles',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'temperatureK',
            label: 'Temperature',
            min: 100,
            max: 650,
            step: 10,
            defaultValue: 330,
            unit: 'K',
          },
        ],
        particles: {
          mode: 'state_change',
          temperatureK: 330,
          containerLabel: 'Heated Chamber',
          showHeatSource: true,
          species: [
            {
              name: 'Heated Molecules',
              symbol: 'M',
              color: '#F59E0B',
              count: 24,
              radius: 8,
              behavior: 'free',
            },
          ],
        },
      },
      {
        id: 'heat-scene-3',
        sceneNumber: 3,
        title: 'High Temperature: Rapid Gas Collisions',
        shortExplanation: 'At high temperatures, molecules race across the container and bounce energetically.',
        narration:
          'At 550 K, molecules move at high velocity in all directions, colliding frequently with one another and the container walls. Higher collision force against the walls is what we measure as higher gas pressure.',
        keyTakeaway: 'Faster, harder collisions explain why heated gases expand or build pressure.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Super-warmed particles zoom like excited runners and bounce hard off the walls!',
            narration:
              'Turn the heat way up, and our tiny travelers zoom across the entire container like excited runners on a playground! Every time they bump hard against the walls, they push outward. When billions of tiny particles push together like that, we feel it as gas pressure—just like air swelling up a warm football.',
            keyTakeaway: 'Hot particles race fast and push harder against walls, creating pressure.',
          },
          intermediate: {
            shortExplanation: 'At high temperatures, molecules race across the container and bounce energetically.',
            narration:
              'At 550 Kelvin, molecules move rapidly in all directions, colliding frequently with each other and with the container walls. Because each impact happens at a higher speed and more often, the combined push on the walls rises—which is why heating a sealed gas increases its pressure.',
            keyTakeaway: 'Faster, more frequent wall collisions explain why heated gases build pressure or expand.',
          },
          advanced: {
            shortExplanation: 'Elevated temperature raises root-mean-square speed, increasing momentum transfer to container walls.',
            narration:
              'At 550 Kelvin, average translational kinetic energy scales directly with absolute temperature. Consequently, molecules travel with higher root-mean-square velocity, transferring greater momentum per collision and striking the container walls at a higher collision rate—producing measurable increases in gas pressure.',
            keyTakeaway: 'Gas pressure rises with temperature because both collision frequency and momentum transfer increase.',
          },
        },
        durationSec: 9,
        componentType: 'particles',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'temperatureK',
            label: 'Temperature',
            min: 100,
            max: 650,
            step: 10,
            defaultValue: 550,
            unit: 'K',
          },
        ],
        particles: {
          mode: 'thermal',
          temperatureK: 550,
          containerLabel: 'High-Energy Gas Chamber',
          showHeatSource: true,
          species: [
            {
              name: 'Fast Gas Molecules',
              symbol: 'G',
              color: '#F43F5E',
              count: 26,
              radius: 7,
              behavior: 'free',
            },
          ],
        },
      },
    ],
  },
  {
    id: 'sample-math-visual-addition',
    question: 'Why does 1 + 1 equal 2?',
    title: 'Why Does 1 + 1 Equal 2?',
    detectedSubject: 'Mathematics',
    learningLevel: 'intermediate',
    learningObjective:
      'See why 1 + 1 = 2 by combining single countable objects into a grouped total and extending the same rule to larger numbers.',
    overview:
      'Numbers count distinct objects. When one object is joined with one more object without losing or duplicating either, counting the combined set always yields two.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'math-scene-1',
        sceneNumber: 1,
        title: 'Counting One Object and One More Object',
        shortExplanation: 'Start with 1 blue block and 1 amber block side by side.',
        narration:
          'Let us look at what the number 1 actually means. On the left we have one single blue block, and on the right we have one single amber block. Because each block represents a quantity of one, bringing them together sets up the addition 1 plus 1. Next, watch what happens when we join them into a single group.',
        keyTakeaway: 'Each "1" represents one single, countable object.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Imagine you hold 1 mango in your left hand and your friend hands you 1 more mango.',
            narration:
              'Suppose you are holding one sweet mango in your left hand—that is one block here in blue. Now your friend walks over and puts one more mango in your right hand—that is the amber block! When you put both mangoes in your basket and count them together, one, two, you have two mangoes. Joining single items together is what we call addition!',
            keyTakeaway: 'Putting 1 item together with 1 more item always gives 2 items when you count them.',
          },
          intermediate: {
            shortExplanation: 'Start with 1 blue block and 1 amber block side by side.',
            narration:
              'Let us examine what the symbol 1 represents. On the left we have one distinct blue block, and on the right we have one distinct amber block. When we join two separate groups into one combined set without adding extra pieces or taking any away, counting from left to right gives 2. Next, let us apply this same rule to larger groups.',
            keyTakeaway: 'Each "1" stands for a single distinct object, and combining them preserves the total count.',
          },
          advanced: {
            shortExplanation: 'Addition combines two disjoint unit sets while conserving total cardinality.',
            narration:
              'In arithmetic, the number 1 represents the count—or cardinality—of a set containing a single distinct element. When two disjoint sets of size 1 are united into a single set, no elements overlap or vanish, so a one-to-one count of the union yields 2. This conservation of count underlies why 1 + 1 = 2 universally.',
            keyTakeaway: 'Combining two disjoint unit sets preserves element count, yielding a union cardinality of 2.',
          },
        },
        durationSec: 9,
        componentType: 'math',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'leftValue',
            label: 'First Group (A)',
            min: 1,
            max: 10,
            step: 1,
            defaultValue: 1,
            unit: 'blocks',
          },
          {
            key: 'rightValue',
            label: 'Second Group (B)',
            min: 1,
            max: 10,
            step: 1,
            defaultValue: 1,
            unit: 'blocks',
          },
        ],
        math: {
          mode: 'objects',
          operation: 'add',
          leftValue: 1,
          rightValue: 1,
          objectLabel: 'Blocks',
          objectColor: '#38BDF8',
          secondaryColor: '#F59E0B',
        },
      },
      {
        id: 'math-scene-2',
        sceneNumber: 2,
        title: 'Combining Larger Groups Always Preserves the Count',
        shortExplanation: 'Try sliding 4 + 3 or adjusting the sliders to test any sum.',
        narration:
          'When we combine the two blocks, neither block disappears—so counting from left to right gives one, two! This exact same counting rule works for any numbers. Here we combine 4 blue blocks and 3 amber blocks to make 7. Next, let us see how repeated addition looks on a graph.',
        keyTakeaway: 'Addition joins quantities without creating or losing objects (1 + 1 = 2, 4 + 3 = 7).',
        levelVariants: {
          beginner: {
            shortExplanation: 'Whether you combine 1 + 1 mangoes or 4 + 3 toy cars, counting every piece gives the true total.',
            narration:
              'Look! Our blue team now has 4 blocks and the amber team has 3 blocks. If both teams march onto the same mat, none of them hide or vanish—so counting every single block gives seven! Try moving the sliders yourself to play with different teams of blocks.',
            keyTakeaway: 'The same counting rule works for any groups: 4 plus 3 always makes 7.',
          },
          intermediate: {
            shortExplanation: 'Try sliding 4 + 3 or adjusting the sliders to test any sum.',
            narration:
              'Notice that the exact same rule holds whether we add 1 + 1 or 4 + 3. Joining 4 blue blocks with 3 amber blocks keeps every individual block intact, producing a combined count of 7. Also notice that swapping the order—3 + 4—gives the exact same total. Next, let us look at what happens when we repeat addition.',
            keyTakeaway: 'Addition joins quantities without creating or losing objects, regardless of group order.',
          },
          advanced: {
            shortExplanation: 'Finite addition obeys closure and commutativity because union size depends only on member count.',
            narration:
              'Extending from 1 + 1 to 4 + 3 illustrates two fundamental properties of addition: closure—two whole numbers always sum to a whole number—and commutativity, meaning 4 + 3 equals 3 + 4 because set union order does not alter total cardinality. Next, we map repeated constant addition onto a coordinate plane.',
            keyTakeaway: 'Set union preservation directly establishes both closure and commutativity of addition.',
          },
        },
        durationSec: 10,
        componentType: 'math',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'leftValue',
            label: 'First Group (A)',
            min: 1,
            max: 10,
            step: 1,
            defaultValue: 4,
            unit: 'blocks',
          },
          {
            key: 'rightValue',
            label: 'Second Group (B)',
            min: 1,
            max: 10,
            step: 1,
            defaultValue: 3,
            unit: 'blocks',
          },
        ],
        math: {
          mode: 'objects',
          operation: 'add',
          leftValue: 4,
          rightValue: 3,
          objectLabel: 'Blocks',
          objectColor: '#38BDF8',
          secondaryColor: '#F59E0B',
        },
      },
      {
        id: 'math-scene-3',
        sceneNumber: 3,
        title: 'Repeated Addition Forms a Straight Line',
        shortExplanation: 'Adding 1 step at a time builds steady linear growth: y = mx + b.',
        narration:
          'If you keep adding the same amount over and over—like adding 1 every step—the total climbs at a steady, predictable pace. On a coordinate graph, that constant addition creates a straight line. Adjust the slope slider to see how adding more per step makes the line steeper.',
        keyTakeaway: 'Repeated addition forms a linear relationship on a coordinate graph.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Imagine climbing stairs where every single step takes you up by the exact same height.',
            narration:
              'Think of walking up a neat staircase where every single step lifts you up by 1 block! One step takes you to 2, the next step takes you to 3, and every step climbs at the same steady angle. When we draw those stair steps on a grid, they line up into a perfectly straight path!',
            keyTakeaway: 'Adding the same amount each step builds a straight, steady path.',
          },
          intermediate: {
            shortExplanation: 'Adding 1 step at a time builds steady linear growth: y = mx + b.',
            narration:
              'If you start at 1 and keep adding 1 for every step forward, your total grows at a constant rate. Plotting each step on an x-y coordinate grid forms a straight line, written as y = mx + b. Try adjusting the slope slider m to see how adding a larger step each time makes the line climb more steeply.',
            keyTakeaway: 'Constant repeated addition produces a straight linear graph with constant slope.',
          },
          advanced: {
            shortExplanation: 'Constant discrete increments correspond to a constant first derivative (slope m) in y = mx + b.',
            narration:
              'Repeated addition of a constant increment m across equal horizontal steps produces a constant rate of change, delta y over delta x equals m. On the Cartesian plane, this defines a linear function y = mx + b, where m sets the gradient and b determines the vertical intercept at x = 0.',
            keyTakeaway: 'Linear functions model constant additive change with slope m representing the per-unit increment.',
          },
        },
        durationSec: 9,
        componentType: 'math',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'coeffA',
            label: 'Slope (m)',
            min: -3,
            max: 4,
            step: 0.5,
            defaultValue: 1,
            unit: '',
          },
          {
            key: 'coeffC',
            label: 'Starting Value (b)',
            min: -4,
            max: 5,
            step: 1,
            defaultValue: 1,
            unit: '',
          },
        ],
        math: {
          mode: 'graph',
          functionType: 'linear',
          coeffA: 1,
          coeffB: 0,
          coeffC: 1,
          equationText: 'y = 1.0x + 1.0',
        },
      },
    ],
  },
  {
    id: 'sample-biology-photosynthesis',
    question: 'How does photosynthesis work?',
    title: 'How Plants Turn Sunlight Into Food: Photosynthesis',
    detectedSubject: 'Biology',
    learningLevel: 'intermediate',
    learningObjective:
      'Trace how chloroplasts capture light energy to convert water and carbon dioxide into glucose and oxygen.',
    overview:
      'Photosynthesis is the biochemical process where plants, algae, and some bacteria convert light energy into chemical energy stored in sugar molecules.',
    accuracyNote:
      'The light-dependent reactions and Calvin cycle are summarized as a unified chloroplast transformation for clarity.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'photo-scene-1',
        sceneNumber: 1,
        title: 'Capturing Light & Raw Ingredients in the Leaf',
        shortExplanation: 'Leaves gather sunlight, carbon dioxide from air, and water from roots.',
        narration:
          'Inside a green leaf, chlorophyll molecules absorb photons of sunlight. At the same time, water (H2O) travels upward from the roots through xylem vessels, while carbon dioxide (CO2) enters through microscopic pores called stomata.',
        keyTakeaway: 'Photosynthesis requires three inputs: light energy, water, and carbon dioxide.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Imagine a green leaf is a sunny kitchen collecting sunbeams, sips of water, and fresh air!',
            narration:
              'Welcome inside a green leaf—nature’s own sunny kitchen! Tiny green workers inside the leaf catch bright sunbeams, just like solar panels. Meanwhile, long drinking straws carry water up from the roots, and tiny windows on the leaf open to let in a gas from the air called carbon dioxide. Scientists name those green kitchens chloroplasts, and the tiny air windows are called stomata!',
            keyTakeaway: 'A leaf gathers sunlight, water from the soil, and carbon dioxide from the air to make its food.',
          },
          intermediate: {
            shortExplanation: 'Leaves gather sunlight, carbon dioxide from air, and water from roots.',
            narration:
              'Inside a green leaf, green pigment molecules called chlorophyll absorb energy from sunlight. At the same time, water travels upward from the plant roots through tube-like xylem vessels, while carbon dioxide gas enters from the air through microscopic leaf pores called stomata. Next, let us see how the leaf combines these three ingredients.',
            keyTakeaway: 'Photosynthesis requires three essential inputs: light energy, water, and carbon dioxide.',
          },
          advanced: {
            shortExplanation: 'Chlorophyll captures photons while xylem supplies water and stomata regulate CO2 diffusion.',
            narration:
              'Within leaf mesophyll cells, chlorophyll pigments inside chloroplasts absorb blue and red wavelengths of light, exciting electrons to higher energy states. Simultaneously, cohesion-tension pulls water up through xylem vessels, while guard cells open stomatal pores so atmospheric carbon dioxide diffuses into internal air spaces.',
            keyTakeaway: 'Specialized leaf structures synchronize photon capture, water transport, and gas diffusion.',
          },
        },
        durationSec: 9,
        componentType: 'anatomy_diagram',
        isConceptualDiagram: true,
        simplificationNote: 'Chloroplast internal thylakoids and stroma are shown schematically.',
        interactiveParams: [
          {
            key: 'rateMultiplier',
            label: 'Sunlight Intensity',
            min: 0.4,
            max: 2.2,
            step: 0.2,
            defaultValue: 1.2,
            unit: 'x',
            description: 'Increase light intensity to speed up photon absorption and oxygen release.',
          },
        ],
        anatomyDiagram: {
          template: 'leaf_photosynthesis',
          rateMultiplier: 1.2,
          caption: 'Click any labeled leaf structure to inspect its biological role.',
          hotspots: [
            {
              id: 'sunlight',
              label: 'Sunlight (Photons)',
              detail: 'Provides the energy needed to split water molecules and power sugar synthesis.',
              x: 18,
              y: 22,
              color: '#FBBF24',
            },
            {
              id: 'chloroplast',
              label: 'Chloroplast & Chlorophyll',
              detail: 'Organelle containing green chlorophyll pigment where light reactions and the Calvin cycle happen.',
              x: 50,
              y: 48,
              color: '#10B981',
            },
            {
              id: 'stomata',
              label: 'Stomata (CO2 Entry / O2 Exit)',
              detail: 'Tiny adjustable pores on the leaf surface that let CO2 in and release oxygen gas.',
              x: 24,
              y: 78,
              color: '#38BDF8',
            },
            {
              id: 'xylem',
              label: 'Xylem Water Transport',
              detail: 'Vascular tubes bringing water (H2O) upward from the plant roots to leaf cells.',
              x: 78,
              y: 74,
              color: '#0EA5E9',
            },
          ],
        },
      },
      {
        id: 'photo-scene-2',
        sceneNumber: 2,
        title: 'Chemical Transformation Inside the Chloroplast',
        shortExplanation: '6 CO2 + 6 H2O + Light Energy transforms into Glucose (C6H12O6) + 6 O2.',
        narration:
          'Light energy splits water molecules, releasing oxygen gas as a byproduct and charging energy carriers (ATP and NADPH). Those carriers then combine carbon dioxide molecules into glucose sugar.',
        keyTakeaway: 'Light energy is stored inside the chemical bonds of glucose.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Inside the green kitchen, sunlight helps mix water and air into sweet plant sugar and fresh oxygen!',
            narration:
              'Once all three ingredients arrive in the leaf kitchen, sunlight acts like the cooking heat! It splits the water drops apart, sending fresh oxygen out into the sky for us to breathe. Then it links the leftover pieces with carbon dioxide to bake sweet sugar—called glucose—so the plant can grow strong!',
            keyTakeaway: 'Plants use sun energy to turn water and carbon dioxide into sugar food and fresh oxygen.',
          },
          intermediate: {
            shortExplanation: '6 CO2 + 6 H2O + Light Energy transforms into Glucose (C6H12O6) + 6 O2.',
            narration:
              'Inside the chloroplast, light energy splits water molecules, releasing oxygen gas out into the air and charging temporary energy carriers. The plant then uses that stored energy to join carbon dioxide molecules into glucose sugar, which stores solar energy inside chemical bonds.',
            keyTakeaway: 'Light energy splits water, releases oxygen, and stores energy in glucose sugar.',
          },
          advanced: {
            shortExplanation: 'Light reactions generate ATP/NADPH and O2 from water; the Calvin cycle fixes CO2 into glucose.',
            narration:
              'Photosynthesis proceeds in two coupled stages: first, light-dependent reactions along thylakoid membranes oxidize water to release oxygen while generating ATP and NADPH—cellular energy and electron carriers. Second, the Calvin cycle in the surrounding fluid uses ATP and NADPH to fix carbon dioxide into three-carbon sugars that assemble into glucose.',
            keyTakeaway: 'Coupled light reactions and the Calvin cycle convert solar photons into stable chemical bonds in glucose.',
          },
        },
        durationSec: 9,
        componentType: 'process_flow',
        isConceptualDiagram: true,
        interactiveParams: [
          {
            key: 'flowSpeed',
            label: 'Reaction Rate',
            min: 0.5,
            max: 2.5,
            step: 0.25,
            defaultValue: 1.0,
            unit: 'x',
          },
        ],
        processFlow: {
          title: 'Photosynthesis Inputs & Outputs',
          flowSpeed: 1.0,
          nodes: [
            {
              id: 'light',
              label: 'Sunlight',
              sublabel: 'Photons',
              detail: 'Light energy excites electrons in chlorophyll.',
              x: 18,
              y: 24,
              color: '#FBBF24',
              icon: 'sun',
            },
            {
              id: 'water',
              label: 'Water (6 H2O)',
              sublabel: 'From Roots',
              detail: 'Split to supply electrons and hydrogen ions, releasing oxygen.',
              x: 18,
              y: 52,
              color: '#38BDF8',
              icon: 'droplet',
            },
            {
              id: 'co2',
              label: 'Carbon Dioxide (6 CO2)',
              sublabel: 'Via Stomata',
              detail: 'Carbon atoms are fixed into sugar chains during the Calvin cycle.',
              x: 18,
              y: 80,
              color: '#94A3B8',
              icon: 'cloud',
            },
            {
              id: 'chloro',
              label: 'Chloroplast',
              sublabel: 'Reaction Site',
              detail: 'Converts solar energy into stable chemical energy.',
              x: 52,
              y: 52,
              color: '#10B981',
              icon: 'leaf',
            },
            {
              id: 'glucose',
              label: 'Glucose (C6H12O6)',
              sublabel: 'Stored Food',
              detail: 'Fuel for plant growth, respiration, and cellulose.',
              x: 84,
              y: 36,
              color: '#F59E0B',
              icon: 'atom',
            },
            {
              id: 'oxygen',
              label: 'Oxygen (6 O2)',
              sublabel: 'Released to Air',
              detail: 'Essential gas released back into Earth’s atmosphere.',
              x: 84,
              y: 70,
              color: '#34D399',
              icon: 'circle',
            },
          ],
          links: [
            { from: 'light', to: 'chloro', label: 'Energy', color: '#FBBF24', particleCount: 4, curved: -10 },
            { from: 'water', to: 'chloro', label: 'H2O', color: '#38BDF8', particleCount: 4, curved: 0 },
            { from: 'co2', to: 'chloro', label: 'CO2', color: '#CBD5E1', particleCount: 4, curved: 10 },
            { from: 'chloro', to: 'glucose', label: 'Sugar', color: '#F59E0B', particleCount: 4, curved: -12 },
            { from: 'chloro', to: 'oxygen', label: 'O2', color: '#34D399', particleCount: 4, curved: 12 },
          ],
        },
      },
      {
        id: 'photo-scene-3',
        sceneNumber: 3,
        title: 'Why Photosynthesis Sustains Life on Earth',
        shortExplanation: 'Glucose feeds the plant and food webs, while oxygen replenishes the atmosphere.',
        narration:
          'Glucose travels through the plant’s phloem to feed roots, fruits, and growing stems. Meanwhile, the released oxygen supports cellular respiration in animals, humans, and plants themselves.',
        keyTakeaway: 'Photosynthesis connects solar energy to nearly all food chains and atmospheric oxygen.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Plants share fresh oxygen for us to breathe, while we breathe out carbon dioxide they can reuse!',
            narration:
              'Think of plants and animals as partners sharing a giant gift loop! Plants make sweet sugar for themselves and send fresh oxygen into the air so people, birds, and elephants can breathe. When animals breathe out carbon dioxide, plants happily catch it and start the kitchen again!',
            keyTakeaway: 'Plants and animals depend on each other in a continuous cycle of food and breath.',
          },
          intermediate: {
            shortExplanation: 'Glucose feeds the plant and food webs, while oxygen replenishes the atmosphere.',
            narration:
              'The glucose made in leaves travels through phloem tubes to nourish roots, stems, seeds, and fruits—and ultimately feeds animals that eat plants. At the same time, the oxygen released into the air fuels respiration in humans, animals, and plants, returning carbon dioxide to complete the cycle.',
            keyTakeaway: 'Photosynthesis sustains global food webs and keeps atmospheric oxygen and carbon dioxide in balance.',
          },
          advanced: {
            shortExplanation: 'Photosynthesis anchors primary productivity and balances global oxygen-carbon exchange with respiration.',
            narration:
              'Synthesized sugars are exported via phloem translocation to build structural cellulose, starch reserves, and metabolic fuel across ecosystems. Because photosynthesis consumes CO2 and releases O2—the exact inverse of aerobic cellular respiration—the two pathways form Earth’s primary biological carbon and energy cycle.',
            keyTakeaway: 'Photosynthesis and respiration form the coupled biochemical loop driving biosphere energy flow.',
          },
        },
        durationSec: 8,
        componentType: 'process_flow',
        isConceptualDiagram: true,
        processFlow: {
          title: 'Global Energy & Oxygen Cycle',
          flowSpeed: 1.0,
          nodes: [
            {
              id: 'plant',
              label: 'Plants & Algae',
              sublabel: 'Producers',
              detail: 'Produce glucose and O2 using sunlight.',
              x: 24,
              y: 50,
              color: '#10B981',
              icon: 'leaf',
            },
            {
              id: 'animals',
              label: 'Living Organisms',
              sublabel: 'Respiration',
              detail: 'Use oxygen and sugars to generate cellular ATP, releasing CO2.',
              x: 76,
              y: 50,
              color: '#38BDF8',
              icon: 'heart',
            },
          ],
          links: [
            { from: 'plant', to: 'animals', label: 'O2 + Glucose', color: '#34D399', particleCount: 5, curved: -28 },
            { from: 'animals', to: 'plant', label: 'CO2 + H2O', color: '#F59E0B', particleCount: 5, curved: -28 },
          ],
        },
      },
    ],
  },
  {
    id: 'sample-geography-water-cycle',
    question: 'How does the water cycle work?',
    title: 'The Continuous Water Cycle Across Earth',
    detectedSubject: 'Geography',
    learningLevel: 'intermediate',
    learningObjective:
      'Understand how solar energy and gravity continuously move water between oceans, atmosphere, clouds, and land.',
    overview:
      'Earth’s water is recycled endlessly through evaporation, condensation, precipitation, and collection—driven by heat from the Sun and Earth’s gravity.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'water-scene-1',
        sceneNumber: 1,
        title: 'Solar Heating & Evaporation',
        shortExplanation: 'The Sun warms ocean and lake surfaces, turning liquid water into rising vapor.',
        narration:
          'Solar radiation heats water in oceans, rivers, and soil. Faster-moving surface molecules escape into the air as invisible water vapor—a process called evaporation (plus transpiration from plants).',
        keyTakeaway: 'Solar heat powers evaporation, lifting water vapor into the atmosphere.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Warm sunshine turns tiny drops from the lake and trees into invisible water fairies floating skyward!',
            narration:
              'Imagine a bright morning sun warming up a sparkling blue lake! As the water gets cozy and warm, tiny invisible drops float upward into the sky like rising steam from a warm pot—and leafy trees puff out tiny sips of water too. We call this upward trip evaporation when it comes from water, and transpiration when it comes from leaves!',
            keyTakeaway: 'Warm sunlight lifts invisible water vapor from lakes, oceans, and plants into the sky.',
          },
          intermediate: {
            shortExplanation: 'The Sun warms ocean and lake surfaces, turning liquid water into rising vapor.',
            narration:
              'Energy from the Sun warms water across oceans, lakes, rivers, and moist soil. As surface water warms up, molecules gain enough speed to break away from the liquid and rise into the air as invisible water vapor—a process called evaporation, joined by transpiration released through plant leaves.',
            keyTakeaway: 'Solar heating powers evaporation and transpiration, moving water into the atmosphere.',
          },
          advanced: {
            shortExplanation: 'Absorbed solar radiation supplies latent heat of vaporization, driving evaporation and transpiration.',
            narration:
              'Incoming solar radiation supplies the latent heat required for surface water molecules to overcome hydrogen-bonding forces and enter the gas phase. Combined with stomatal transpiration from vegetation, warm moist air becomes less dense than drier surrounding air and rises via atmospheric convection.',
            keyTakeaway: 'Solar latent heat transfer and buoyancy drive water vapor upward into the troposphere.',
          },
        },
        durationSec: 8,
        componentType: 'process_flow',
        isConceptualDiagram: true,
        interactiveParams: [
          {
            key: 'flowSpeed',
            label: 'Solar Heating Rate',
            min: 0.5,
            max: 2.5,
            step: 0.25,
            defaultValue: 1.1,
            unit: 'x',
          },
        ],
        processFlow: {
          title: 'Stage 1: Evaporation & Transpiration',
          flowSpeed: 1.1,
          nodes: [
            {
              id: 'sun',
              label: 'Solar Radiation',
              sublabel: 'Energy Source',
              detail: 'Provides thermal energy that breaks hydrogen bonds at the water surface.',
              x: 20,
              y: 22,
              color: '#FBBF24',
              icon: 'sun',
            },
            {
              id: 'ocean',
              label: 'Oceans & Lakes',
              sublabel: 'Liquid Reservoir',
              detail: 'Holds ~97% of Earth’s water; surface warming drives evaporation.',
              x: 24,
              y: 76,
              color: '#0EA5E9',
              icon: 'droplet',
            },
            {
              id: 'plants',
              label: 'Forests & Soil',
              sublabel: 'Transpiration',
              detail: 'Plants release water vapor through their leaves.',
              x: 54,
              y: 76,
              color: '#10B981',
              icon: 'leaf',
            },
            {
              id: 'vapor',
              label: 'Rising Water Vapor',
              sublabel: 'Warm Moist Air',
              detail: 'Invisible water gas rises into cooler upper air.',
              x: 52,
              y: 26,
              color: '#7DD3FC',
              icon: 'cloud',
            },
          ],
          links: [
            { from: 'sun', to: 'ocean', label: 'Heat', color: '#FBBF24', particleCount: 4, curved: 8 },
            { from: 'ocean', to: 'vapor', label: 'Evaporation', color: '#38BDF8', particleCount: 5, curved: -10 },
            { from: 'plants', to: 'vapor', label: 'Transpiration', color: '#34D399', particleCount: 3, curved: 10 },
          ],
        },
      },
      {
        id: 'water-scene-2',
        sceneNumber: 2,
        title: 'Cooling & Condensation Into Clouds',
        shortExplanation: 'As warm vapor rises and cools, it condenses onto tiny dust particles to form clouds.',
        narration:
          'High in the troposphere, air temperature drops. Water vapor loses thermal energy and condenses into millions of microscopic liquid droplets or ice crystals suspended in clouds.',
        keyTakeaway: 'Cooling causes water vapor to condense back into visible cloud droplets.',
        levelVariants: {
          beginner: {
            shortExplanation: 'High up where the air is chilly, water vapor huddles into fluffy clouds and falls back as rain!',
            narration:
              'Up high near the mountaintops, the air feels crisp and chilly! Our invisible water drops huddle together on tiny specks of dust to form big, fluffy clouds—that huddling is called condensation. When the cloud droplets grow too heavy to float, gravity pulls them down as rain to fill our rivers and flow back to the sea!',
            keyTakeaway: 'Cold upper air turns vapor into clouds, and gravity pulls heavy drops back as rain.',
          },
          intermediate: {
            shortExplanation: 'As warm vapor rises and cools, it condenses onto tiny dust particles to form clouds.',
            narration:
              'High in the atmosphere, air temperature drops sharply. As rising water vapor cools, it loses heat and condenses around microscopic dust particles into liquid cloud droplets. Once droplets collide and grow heavy enough, gravity pulls them down as rain or snow, feeding rivers that flow back to the ocean.',
            keyTakeaway: 'Cooling forms clouds through condensation, while gravity drives precipitation and runoff.',
          },
          advanced: {
            shortExplanation: 'Adiabatic cooling lowers vapor below its dew point, initiating condensation around cloud nuclei.',
            narration:
              'As rising air parcels expand under lower atmospheric pressure, they cool until relative humidity reaches saturation. Water vapor then condenses onto microscopic airborne dust or salt particles—called condensation nuclei—forming clouds; when droplet weight exceeds updraft support, precipitation and surface runoff return water to basins.',
            keyTakeaway: 'Cloud formation depends on cooling to the dew point and nucleation before gravitational precipitation.',
          },
        },
        durationSec: 8,
        componentType: 'process_flow',
        isConceptualDiagram: true,
        interactiveParams: [
          {
            key: 'flowSpeed',
            label: 'Cycle Speed',
            min: 0.5,
            max: 2.5,
            step: 0.25,
            defaultValue: 1.0,
            unit: 'x',
          },
        ],
        processFlow: {
          title: 'Full Hydrological Loop',
          flowSpeed: 1.0,
          nodes: [
            {
              id: 'ocean',
              label: 'Ocean',
              sublabel: 'Evaporation',
              detail: 'Warm surface water enters the atmosphere as gas.',
              x: 20,
              y: 76,
              color: '#0284C7',
              icon: 'droplet',
            },
            {
              id: 'cloud',
              label: 'Clouds',
              sublabel: 'Condensation',
              detail: 'Cooling vapor condenses around aerosol particles into droplets.',
              x: 42,
              y: 24,
              color: '#E2E8F0',
              icon: 'cloud',
            },
            {
              id: 'mountain',
              label: 'Highland Rain & Snow',
              sublabel: 'Precipitation',
              detail: 'Heavy droplets fall under gravity as rain, sleet, or snow.',
              x: 78,
              y: 28,
              color: '#60A5FA',
              icon: 'mountain',
            },
            {
              id: 'river',
              label: 'Rivers & Groundwater',
              sublabel: 'Collection & Runoff',
              detail: 'Gravity pulls water downhill through rivers and aquifers back to the sea.',
              x: 76,
              y: 76,
              color: '#22D3EE',
              icon: 'globe',
            },
          ],
          links: [
            { from: 'ocean', to: 'cloud', label: 'Evaporation', color: '#38BDF8', particleCount: 5, curved: -15 },
            { from: 'cloud', to: 'mountain', label: 'Wind Transport', color: '#CBD5E1', particleCount: 4, curved: -8 },
            { from: 'mountain', to: 'river', label: 'Precipitation', color: '#60A5FA', particleCount: 6, curved: 0 },
            { from: 'river', to: 'ocean', label: 'Runoff', color: '#22D3EE', particleCount: 5, curved: 12 },
          ],
        },
      },
      {
        id: 'water-scene-3',
        sceneNumber: 3,
        title: 'Molecular Cooling During Condensation',
        shortExplanation: 'At the particle level, cooling slows fast vapor molecules so they cluster into droplets.',
        narration:
          'When water vapor rises into cold air, its molecules slow down. Slower molecules can no longer escape hydrogen bonding, so they cluster together into tiny liquid cloud droplets.',
        keyTakeaway: 'Condensation is the reverse of evaporation—caused by cooling.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Watch the zooming water particles slow down in the cold sky and hug together into raindrops!',
            narration:
              'Zoom in closely inside a cloud! When the air grows chilly, the speedy water molecules lose their bounce and slow right down. Because they are moving more gently, they stick together again—just like droplets forming on the outside of a cold bottle of juice!',
            keyTakeaway: 'Cooling slows water molecules down so they stick together as liquid drops.',
          },
          intermediate: {
            shortExplanation: 'At the particle level, cooling slows fast vapor molecules so they cluster into droplets.',
            narration:
              'Looking at the particle level, rising water vapor enters colder upper air and transfers heat outward. As the water molecules slow down, their natural attraction pulls them back together into tiny liquid droplets—showing why condensation is the exact reverse of evaporation.',
            keyTakeaway: 'Condensation reverses evaporation when cooling slows molecules enough to cluster.',
          },
          advanced: {
            shortExplanation: 'Reduced kinetic energy allows intermolecular hydrogen bonds to capture gas-phase H2O molecules.',
            narration:
              'At the molecular scale, cooling reduces the kinetic energy distribution of water vapor below the energy required to escape hydrogen-bond attraction. Consequently, colliding H2O molecules coalesce into condensed liquid clusters, releasing latent heat back into the surrounding air.',
            keyTakeaway: 'Condensation occurs when molecular kinetic energy falls below intermolecular binding energy.',
          },
        },
        durationSec: 8,
        componentType: 'particles',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'temperatureK',
            label: 'Air Temperature',
            min: 220,
            max: 420,
            step: 10,
            defaultValue: 265,
            unit: 'K',
          },
        ],
        particles: {
          mode: 'state_change',
          temperatureK: 265,
          containerLabel: 'Upper Atmosphere Air Parcel',
          showHeatSource: false,
          species: [
            {
              name: 'Water Molecules (H2O)',
              symbol: 'H2O',
              color: '#60A5FA',
              count: 24,
              radius: 8,
              behavior: 'free',
            },
          ],
        },
      },
    ],
  },
  {
    id: 'sample-cs-network-packets',
    question: 'How does information travel through a computer network?',
    title: 'How Data Travels Through a Computer Network',
    detectedSubject: 'Computer Studies',
    learningLevel: 'intermediate',
    learningObjective:
      'Follow how information is broken into packets, routed via IP addresses across routers, and reassembled at its destination.',
    overview:
      'The Internet does not send a webpage as one giant block. Instead, data is split into small packets that hop across routers using DNS addresses and network protocols.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'net-scene-1',
        sceneNumber: 1,
        title: 'Step 1: Looking Up the Address (DNS)',
        shortExplanation: 'Your device asks a DNS server to translate a website name into a numeric IP address.',
        narration:
          'When you type a web address, your laptop first sends a tiny DNS query through your local router. The DNS server looks up the matching IP address and sends it back so your device knows where to send data.',
        keyTakeaway: 'DNS works like an address book, turning human domain names into IP addresses.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Before sending a letter, your laptop checks a giant phonebook to find the website’s house number!',
            narration:
              'Imagine you want to mail a postcard to your friend’s website, but you only know their nickname, not their street number! Your laptop sends a quick messenger through your home router to ask a helper—called DNS, the Internet’s phonebook—for the exact number address. Once the number comes back, your laptop knows right where to send its message!',
            keyTakeaway: 'DNS acts like an Internet directory that finds the numeric address for any website name.',
          },
          intermediate: {
            shortExplanation: 'Your device asks a DNS server to translate a website name into a numeric IP address.',
            narration:
              'When you enter a website name, computers cannot route by words alone—they need a numeric IP address. Your laptop sends a short query through your home router to a DNS server, which looks up the matching IP number and replies so your device knows the exact server destination.',
            keyTakeaway: 'DNS translates human-readable website names into numeric IP addresses for routing.',
          },
          advanced: {
            shortExplanation: 'DNS resolution maps domain names to routable IPv4/IPv6 addresses before transport begins.',
            narration:
              'Before an application can open a connection to a domain, the client’s stub resolver queries a recursive DNS resolver via the local gateway. The DNS system traverses hierarchical name records to return the authoritative IPv4 or IPv6 address, enabling layer-3 routing to the target host.',
            keyTakeaway: 'DNS decouples human domain naming from numeric IP network addressing.',
          },
        },
        durationSec: 8,
        componentType: 'network_cs',
        isConceptualDiagram: true,
        interactiveParams: [
          {
            key: 'speedMultiplier',
            label: 'Network Speed',
            min: 0.5,
            max: 2.5,
            step: 0.25,
            defaultValue: 1.0,
            unit: 'x',
          },
        ],
        networkCs: {
          mode: 'network',
          nodes: [
            { id: 'client', label: 'Your Laptop', role: 'client', x: 16, y: 55, detail: 'Requests example.edu' },
            { id: 'router', label: 'Home Router', role: 'router', x: 46, y: 55, detail: 'Forwards local traffic to ISP' },
            { id: 'dns', label: 'DNS Resolver', role: 'dns', x: 78, y: 26, detail: 'Returns IP: 93.184.216.34' },
            { id: 'server', label: 'Web Server', role: 'server', x: 80, y: 76, detail: 'Waits for HTTP request' },
          ],
          packets: [
            { from: 'client', to: 'router', label: 'DNS?', color: '#38BDF8', startProgress: 0.05, endProgress: 0.3 },
            { from: 'router', to: 'dns', label: 'Lookup', color: '#38BDF8', startProgress: 0.28, endProgress: 0.55 },
            { from: 'dns', to: 'router', label: 'IP Reply', color: '#10B981', startProgress: 0.55, endProgress: 0.8 },
            { from: 'router', to: 'client', label: 'IP Found', color: '#10B981', startProgress: 0.78, endProgress: 0.98 },
          ],
        },
      },
      {
        id: 'net-scene-2',
        sceneNumber: 2,
        title: 'Step 2: Packet Switching Across Routers',
        shortExplanation: 'Data is split into numbered packets that hop across routers and reassemble at the destination.',
        narration:
          'Once your laptop has the IP address, it sends an HTTP request to the web server. The server breaks the webpage into numbered packets—Pkt 1, Pkt 2, Pkt 3—so each packet can route efficiently across the network and reassemble in order.',
        keyTakeaway: 'Packet switching keeps networks fast and resilient even when links are busy.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Instead of sending one giant puzzle box, the server packs numbered pieces into fast little envelopes!',
            narration:
              'Now imagine sending a big 100-page comic book through narrow bike lanes—it would jam the road! So the web server cuts the page into small numbered envelopes called packets, like Packet 1 and Packet 2. Each envelope can take whichever road is clearest, and your laptop puts them back in number order when they arrive!',
            keyTakeaway: 'Breaking messages into small numbered packets lets data travel quickly without blocking roads.',
          },
          intermediate: {
            shortExplanation: 'Data is split into numbered packets that hop across routers and reassemble at the destination.',
            narration:
              'With the IP address known, your laptop sends an HTTP request to the server. Rather than sending the entire webpage in one continuous stream, the server splits it into numbered packets that hop independently across routers—even taking alternate paths if one link is busy—before your laptop reassembles them in order.',
            keyTakeaway: 'Packet switching keeps networks fast, shared, and resilient around busy routes.',
          },
          advanced: {
            shortExplanation: 'Packet switching multiplexes segmented datagrams dynamically across routers, with TCP reassembly at the host.',
            narration:
              'After IP resolution, transport protocols segment application payloads into discrete packets containing source, destination, and sequence headers. Intermediate routers inspect headers to forward packets hop-by-hop along optimal paths, allowing multiple users to share links while the receiving host reorders packets and requests any lost segments.',
            keyTakeaway: 'Independent per-packet routing plus sequence-numbered reassembly achieves scalable, fault-tolerant delivery.',
          },
        },
        durationSec: 9,
        componentType: 'network_cs',
        isConceptualDiagram: true,
        interactiveParams: [
          {
            key: 'speedMultiplier',
            label: 'Packet Speed',
            min: 0.5,
            max: 2.5,
            step: 0.25,
            defaultValue: 1.0,
            unit: 'x',
          },
        ],
        networkCs: {
          mode: 'network',
          nodes: [
            { id: 'client', label: 'Your Laptop', role: 'client', x: 14, y: 50, detail: 'Reassembles packets 1, 2, 3' },
            { id: 'r1', label: 'Router A', role: 'router', x: 42, y: 28, detail: 'Core network hop' },
            { id: 'r2', label: 'Router B', role: 'router', x: 42, y: 72, detail: 'Alternate route hop' },
            { id: 'server', label: 'Web Server', role: 'server', x: 82, y: 50, detail: 'Splits page into packets' },
          ],
          packets: [
            { from: 'client', to: 'r1', label: 'GET /', color: '#F59E0B', startProgress: 0.02, endProgress: 0.25 },
            { from: 'r1', to: 'server', label: 'GET /', color: '#F59E0B', startProgress: 0.24, endProgress: 0.45 },
            { from: 'server', to: 'r1', label: 'PKT 1', color: '#38BDF8', startProgress: 0.46, endProgress: 0.72 },
            { from: 'server', to: 'r2', label: 'PKT 2', color: '#A78BFA', startProgress: 0.52, endProgress: 0.78 },
            { from: 'r1', to: 'client', label: 'PKT 1', color: '#38BDF8', startProgress: 0.72, endProgress: 0.96 },
            { from: 'r2', to: 'client', label: 'PKT 2', color: '#A78BFA', startProgress: 0.78, endProgress: 0.99 },
          ],
        },
      },
      {
        id: 'net-scene-3',
        sceneNumber: 3,
        title: 'Step 3: How Computers Encode Messages in Binary',
        shortExplanation: 'Every network packet is ultimately transmitted as patterns of 1s and 0s (bits).',
        narration:
          'Underneath every packet label is binary code—sequences of electrical, optical, or radio signals representing 1s and 0s. Each bit position doubles in value from right to left (1, 2, 4, 8, 16, 32, 64, 128).',
        keyTakeaway: 'All digital text, images, and network packets travel as binary 1s and 0s.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Inside every wire, computers talk using super-fast light switches that are either ON (1) or OFF (0)!',
            narration:
              'Ever wonder what is actually inside each little packet? Computers do not read letters the way we do—they use rows of tiny switches that are either ON for 1 or OFF for 0! This ON-and-OFF code is called binary, and by flipping eight switches in different patterns, computers can spell every letter and number!',
            keyTakeaway: 'Every digital message travels as simple ON (1) and OFF (0) signals called binary.',
          },
          intermediate: {
            shortExplanation: 'Every network packet is ultimately transmitted as patterns of 1s and 0s (bits).',
            narration:
              'At the physical layer, every packet travels as binary code—sequences of electrical, light, or radio pulses standing for 1s and 0s, called bits. Each bit column doubles in value from right to left: 1, 2, 4, 8, 16, 32, 64, and 128. Here the pattern 01000001 adds 64 plus 1 to encode 65, the letter A.',
            keyTakeaway: 'Computers encode all text, media, and network packets as base-2 binary bit patterns.',
          },
          advanced: {
            shortExplanation: 'Physical links serialize data frames into base-2 bit streams where each bit represents a power of 2.',
            narration:
              'At the link and physical layers, packet headers and payloads are serialized into base-2 bit streams transmitted via voltage shifts, optical pulses, or radio modulation. An 8-bit byte represents integers from 0 to 255 using powers of two, mapping numerical codes like 65 under ASCII or UTF-8 standards back into characters.',
            keyTakeaway: 'Positional base-2 encoding bridges physical binary signaling with structured application data.',
          },
        },
        durationSec: 8,
        componentType: 'network_cs',
        isConceptualDiagram: false,
        interactiveParams: [
          {
            key: 'decimalValue',
            label: 'Byte Value',
            min: 0,
            max: 255,
            step: 1,
            defaultValue: 65,
            unit: 'dec',
            description: 'Change the decimal value (65 = ASCII "A") to see its binary bits update.',
          },
        ],
        networkCs: {
          mode: 'binary',
          decimalValue: 65,
          bitCount: 8,
        },
      },
    ],
  },
  {
    id: 'sample-history-ww1-causes',
    question: 'What caused World War I?',
    title: 'What Caused World War I? Alliances, Rivalries, and 1914',
    detectedSubject: 'History',
    learningLevel: 'intermediate',
    learningObjective:
      'Trace the structural causes (Militarism, Alliances, Imperialism, Nationalism) and the 1914 assassination trigger that turned a regional crisis into a global war.',
    overview:
      'World War I did not start from a single isolated event. Decades of European military build-ups and interlocking mutual-defense treaties created a chain reaction after June 1914.',
    accuracyNote:
      'This timeline focuses on the primary European diplomatic chain of events in 1914.',
    source: 'sample',
    createdAt: '2026-01-01T00:00:00.000Z',
    scenes: [
      {
        id: 'ww1-scene-1',
        sceneNumber: 1,
        title: '1870s–1914: Rising Militarism, Imperialism & Rival Alliances',
        shortExplanation: 'Great powers built massive armies and divided Europe into two opposing alliance blocs.',
        narration:
          'Before 1914, European empires competed fiercely for colonies, naval dominance, and industrial weapons. To deter rivals, nations formed interlocking defense treaties—the Triple Entente and the Triple Alliance—meaning a local conflict could pull everyone in.',
        keyTakeaway: 'Mutual-defense alliances turned regional disputes into continental risks.',
        levelVariants: {
          beginner: {
            shortExplanation: 'Imagine two rival teams at school lining up behind secret promises to jump in if any friend got pushed.',
            narration:
              'Long before the fighting began in 1914, Europe’s big kingdoms acted like two rival teams watching each other nervously across a playground. Each country stockpiled ships and weapons, and signed promises—called alliances—saying “if anyone picks on my teammate, I will join the fight too.” Those stacked promises meant even one small spark could set the whole yard ablaze.',
            keyTakeaway: 'Rival teams, growing armies, and promise treaties made Europe unstable before 1914.',
          },
          intermediate: {
            shortExplanation: 'Great powers built massive armies and divided Europe into two opposing alliance blocs.',
            narration:
              'In the decades before 1914, major European powers competed for overseas colonies, industrial wealth, and larger navies and armies—a build-up historians remember with M-A-I-N: Militarism, Alliances, Imperialism, and Nationalism. Because nations formed two rival defense blocs, any local clash risked pulling all six powers into war.',
            keyTakeaway: 'Mutual-defense alliances and arms races turned regional disputes into continental risks.',
          },
          advanced: {
            shortExplanation: 'Structural rivalries—militarism, interlocking alliances, imperialism, and Balkan nationalism—destabilized Europe.',
            narration:
              'By 1914, Europe’s balance-of-power diplomacy had hardened into rigid bipolar blocs: the Triple Alliance and the Triple Entente. Industrial arms races, colonial competition, and rising nationalism in the Balkans—where Slavic groups resisted Austro-Hungarian rule—meant security fears drove governments toward pre-emptive mobilization plans rather than flexible diplomacy.',
            keyTakeaway: 'Interlocking alliance commitments and rigid mobilization schedules magnified regional crises.',
          },
        },
        durationSec: 9,
        componentType: 'timeline',
        isConceptualDiagram: true,
        timeline: {
          eraTitle: 'Long-Term Causes (M.A.I.N.)',
          showCauseArrows: true,
          events: [
            {
              year: '1882',
              title: 'Triple Alliance Formed',
              summary: 'Germany, Austria-Hungary, and Italy pledge mutual military support.',
              causeTag: 'Alliances',
              color: '#F59E0B',
            },
            {
              year: '1890s–1914',
              title: 'Anglo-German Arms Race',
              summary: 'Rapid expansion of battleships, artillery, and mobilization railways.',
              causeTag: 'Militarism',
              color: '#F43F5E',
            },
            {
              year: '1907',
              title: 'Triple Entente Completed',
              summary: 'Britain, France, and Russia align as a counterbalance bloc.',
              causeTag: 'Alliances',
              color: '#38BDF8',
            },
            {
              year: '1908–1913',
              title: 'Balkan Crises',
              summary: 'Nationalist tensions surge in Southeastern Europe as empires clash.',
              causeTag: 'Nationalism',
              color: '#A78BFA',
            },
          ],
        },
      },
      {
        id: 'ww1-scene-2',
        sceneNumber: 2,
        title: 'June–August 1914: The July Crisis Chain Reaction',
        shortExplanation: 'The assassination in Sarajevo triggered sequential mobilizations and declarations of war.',
        narration:
          'On June 28, 1914, Archduke Franz Ferdinand of Austria-Hungary was assassinated in Sarajevo. Within five weeks, rigid mobilization schedules and alliance treaties triggered a rapid cascade of war declarations across Europe.',
        keyTakeaway: 'A localized assassination escalated into World War I via treaty obligations.',
        levelVariants: {
          beginner: {
            shortExplanation: 'One tragic spark in June 1914 knocked over every treaty like a row of standing dominoes.',
            narration:
              'On June 28, 1914, a prince from Austria-Hungary—Archduke Franz Ferdinand—was killed during a visit to Sarajevo. Austria blamed neighboring Serbia and attacked. Right away, Russia stepped in to help Serbia, Germany stepped in for Austria, and Britain joined to defend Belgium—just like falling dominoes, one after another!',
            keyTakeaway: 'One spark knocked down a chain of alliance promises across all of Europe.',
          },
          intermediate: {
            shortExplanation: 'The assassination in Sarajevo triggered sequential mobilizations and declarations of war.',
            narration:
              'On June 28, 1914, Archduke Franz Ferdinand of Austria-Hungary was assassinated in Sarajevo. When Austria-Hungary declared war on Serbia a month later, Russia mobilized its army to defend Serbia. Germany then declared war on Russia and France, invading neutral Belgium and bringing Britain into World War I.',
            keyTakeaway: 'A localized crisis escalated step-by-step into a world war through treaty obligations.',
          },
          advanced: {
            shortExplanation: 'The July Crisis converted a Balkan assassination into continental war via rigid railway mobilization timetables.',
            narration:
              'Following Franz Ferdinand’s assassination in Sarajevo, Austria-Hungary issued an ultimatum to Serbia backed by German diplomatic support. Once Austria declared war on July 28 and Russia ordered full mobilization, Germany executed the Schlieffen Plan—invading France through neutral Belgium to avoid a prolonged two-front war—prompting Britain to enter on August 4.',
            keyTakeaway: 'Inflexible mobilization doctrines and alliance escalations foreclosed diplomatic de-escalation in July 1914.',
          },
        },
        durationSec: 9,
        componentType: 'timeline',
        isConceptualDiagram: true,
        timeline: {
          eraTitle: 'The July 1914 Escalation',
          showCauseArrows: true,
          events: [
            {
              year: 'Jun 28',
              title: 'Sarajevo Assassination',
              summary: 'Archduke Franz Ferdinand is killed, prompting Austria-Hungary to confront Serbia.',
              causeTag: 'Trigger',
              color: '#F43F5E',
            },
            {
              year: 'Jul 28–30',
              title: 'Austria Declares War & Russia Mobilizes',
              summary: 'Austria-Hungary attacks Serbia; Russia mobilizes forces to protect Serbia.',
              causeTag: 'Escalation',
              color: '#F59E0B',
            },
            {
              year: 'Aug 1–3',
              title: 'Germany Declares War on Russia & France',
              summary: 'Following its two-front war plan, Germany moves against France via Belgium.',
              causeTag: 'Alliances',
              color: '#A78BFA',
            },
            {
              year: 'Aug 4',
              title: 'Britain Enters the War',
              summary: 'Invasion of neutral Belgium brings the British Empire into the conflict.',
              causeTag: 'Global War',
              color: '#38BDF8',
            },
          ],
        },
      },
    ],
  },
];
