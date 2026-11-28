import React from 'react';

interface AboutViewProps {
  onStartAsking: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({ onStartAsking }) => {
  const engines = [
    {
      name: 'Particles & Thermal Motion',
      desc: 'Simulates lattice vibrations, liquid flow, gas collisions, diffusion across membranes, and temperature-dependent kinetic speed.',
    },
    {
      name: 'Mathematical Visualizers',
      desc: 'Animates arithmetic object grouping, linear/quadratic/sine coordinate graphs with moving tracers, and geometric proofs.',
    },
    {
      name: 'Process & Cycle Flows',
      desc: 'Builds multi-node cause-and-effect networks with directional moving pulses for biology, chemistry, geography, and economics.',
    },
    {
      name: 'Orbital & Atomic Astronomy',
      desc: 'Models planetary revolution, Earth axial tilt and seasons, gravitational vectors, and Bohr electron shells.',
    },
    {
      name: 'Circuits & Wave Physics',
      desc: 'Renders Ohm’s Law electrical circuits with current velocity and bulb brightness, plus transverse and longitudinal waves.',
    },
    {
      name: 'Networks & Computer Science',
      desc: 'Visualizes DNS lookups, packet switching across routers, binary place values, and sorting algorithms.',
    },
    {
      name: 'Chronological Timelines',
      desc: 'Charts historical eras and cause-and-effect event sequences progressively along a timeline axis.',
    },
    {
      name: 'Anatomy & Conceptual Diagrams',
      desc: 'Interactive labeled cross-sections (heart circulation, leaf photosynthesis, cells, Earth layers, and schematic diagrams).',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="space-y-3">
        <p className="text-sm font-semibold text-indigo-800">About VisualLearn</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Don’t Just Read It. See It. Understand It.
        </h1>
        <p className="text-base text-slate-600 leading-relaxed max-w-3xl">
          VisualLearn helps students grasp challenging classroom concepts by pairing Google Gemini’s
          structured pedagogical reasoning with a deterministic, reusable HTML5 Canvas animation
          engine. Instead of generating static text or unpredictable code, the AI composes
          validated visual scenes with clear explanations and interactive controls.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Educational Accuracy Commitments</h2>
        <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
          <li>
            <strong>Structured Visual Instructions:</strong> Every AI-generated lesson is validated
            against a strict schema before rendering, ensuring reliable playback and accurate labels.
          </li>
          <li>
            <strong>Honest Simplification Disclosure:</strong> Whenever a visualization scales up
            atoms or summarizes multi-step chemistry for clarity, VisualLearn notes the
            simplification explicitly.
          </li>
          <li>
            <strong>Conceptual Diagrams When Appropriate:</strong> Topics in history, economics, or
            literature render as clean timelines or labeled cause-and-effect diagrams instead of
            misleading physical simulations.
          </li>
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">8 Dynamic Canvas Visualization Engines</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {engines.map((eng) => (
            <div key={eng.name} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900">{eng.name}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{eng.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <div>
        <button
          type="button"
          onClick={onStartAsking}
          className="px-5 py-2.5 bg-indigo-800 hover:bg-indigo-900 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          Ask a Question Now
        </button>
      </div>
    </div>
  );
};
