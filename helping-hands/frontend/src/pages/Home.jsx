import { Component, useMemo, useRef, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Environment, Lightformer } from '@react-three/drei';
import { Shape, ExtrudeGeometry } from 'three';
import { ArrowRight, Heart, Users, Droplets, Utensils, Shirt, ChevronDown, Shield, Zap, Globe } from 'lucide-react';
import StatsCounter from '../components/StatsCounter';
import { getStats } from '../utils/api';

// Sculpted, bevelled 3D heart. A procedural studio environment gives the
// material soft highlights and reflections without external textures or assets.
function HeartSculpture({ still }) {
  const group = useRef();
  const geometry = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(0, 0.56);
    shape.bezierCurveTo(-0.62, 1.38, -1.46, 1.1, -1.42, 0.27);
    shape.bezierCurveTo(-1.38, -0.39, -0.5, -0.86, 0, -1.36);
    shape.bezierCurveTo(0.5, -0.86, 1.38, -0.39, 1.42, 0.27);
    shape.bezierCurveTo(1.46, 1.1, 0.62, 1.38, 0, 0.56);
    const meshGeometry = new ExtrudeGeometry(shape, {
      depth: 0.38, bevelEnabled: true, bevelThickness: 0.18,
      bevelSize: 0.17, bevelSegments: 10, curveSegments: 40, steps: 1
    });
    meshGeometry.center();
    return meshGeometry;
  }, []);

  useFrame((state) => {
    if (group.current && !still) {
      const t = state.clock.elapsedTime;
      group.current.rotation.y = -0.30 + Math.sin(t * 0.48) * 0.15;
      group.current.rotation.z = -0.10 + Math.cos(t * 0.55) * 0.045;
    }
  });

  return (
    <Float speed={still ? 0 : 1.35} rotationIntensity={0.12} floatIntensity={still ? 0 : 0.37}>
      <group ref={group} rotation={[0.12, -0.30, -0.10]}>
        <mesh geometry={geometry} scale={0.93}>
          <meshPhysicalMaterial color="#f23262" metalness={0.28} roughness={0.19} clearcoat={1} clearcoatRoughness={0.085} envMapIntensity={1.3} />
        </mesh>
        <mesh position={[1.57, 0.88, -0.36]}>
          <sphereGeometry args={[0.19, 32, 24]} />
          <meshPhysicalMaterial color="#ffd4b7" metalness={0.2} roughness={0.16} clearcoat={1} />
        </mesh>
        <mesh position={[-1.47, -0.71, 0.19]}>
          <sphereGeometry args={[0.13, 28, 24]} />
          <meshPhysicalMaterial color="#a5c8ff" metalness={0.35} roughness={0.17} clearcoat={1} />
        </mesh>
      </group>
    </Float>
  );
}

function HeartScene({ still }) {
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight intensity={2.2} color="#ffe4dd" position={[4, 5, 4]} />
      <pointLight intensity={7} color="#f998ae" position={[-3, 1, 3]} />
      <pointLight intensity={8} color="#6ea3ff" position={[3, -1, -2]} />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={3.0} color="#ffffff" scale={[4, 2, 1]} position={[0, 3, 4]} />
        <Lightformer intensity={2} color="#ffe2df" scale={[2, 5, 1]} position={[-4, 0, 2]} rotation={[0, Math.PI / 4, 0]} />
        <Lightformer intensity={2.5} color="#7ca9ff" scale={[2, 3, 1]} position={[4, 1, -2]} rotation={[0, -Math.PI / 4, 0]} />
        <Lightformer intensity={1.3} color="#fda4af" scale={[5, 1, 1]} position={[0, -3, 3]} rotation={[Math.PI / 2, 0, 0]} />
      </Environment>
      <HeartSculpture still={still} />
    </>
  );
}

function HeartFallback() {
  return <div className="hh-heart-fallback"><Heart strokeWidth={0.8} fill="#fb4b78" /></div>;
}

class HeartBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <HeartFallback /> : this.props.children; }
}

function HeroArtwork() {
  const still = useReducedMotion();
  return (
    <div className="hh-hero-art" aria-hidden="true">
      <div className="hh-art-halo" />
      <div className="hh-orbit hh-orbit-one" />
      <div className="hh-orbit hh-orbit-two" />
      <div className="hh-heart-shadow" />
      <div className="hh-heart-stage">
        <HeartBoundary>
          <Canvas camera={{ position: [0, 0, 5.8], fov: 41 }} dpr={[1, 1.65]}
            gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
            frameloop={still ? 'demand' : 'always'} fallback={<HeartFallback />}>
            <Suspense fallback={null}><HeartScene still={still} /></Suspense>
          </Canvas>
        </HeartBoundary>
      </div>
      <div className="hh-art-token hh-token-blood"><Droplets /></div>
      <div className="hh-art-token hh-token-food"><Utensils /></div>
      <div className="hh-art-token hh-token-clothes"><Shirt /></div>
      <div className="hh-art-token hh-token-volunteer"><Users /></div>
      <div className="hh-art-pearl hh-pearl-one" />
      <div className="hh-art-pearl hh-pearl-two" />
    </div>
  );
}

const programs = [
  { icon: Droplets, title: 'Blood Donation', desc: 'Organize and participate in life-saving blood donation camps across the city.', color: 'from-red-500 to-crimson-600', link: '/donate' },
  { icon: Utensils, title: 'Food Donation', desc: 'Partner with hotels to redirect surplus food to shelters and those in need.', color: 'from-amber-500 to-orange-500', link: '/donate' },
  { icon: Shirt, title: 'Clothes Donation', desc: 'Collect and distribute clothes to underprivileged communities seasonally.', color: 'from-ocean-500 to-blue-600', link: '/donate' },
  { icon: Users, title: 'Volunteer Programs', desc: 'Apply to volunteer and help coordinate social-service programs.', color: 'from-purple-500 to-violet-600', link: '/volunteer' },
];

const whyUs = [
  { icon: Shield, title: 'Verified records', desc: 'Payment acknowledgements and collection records are stored for review.' },
  { icon: Zap, title: 'Track your contribution', desc: 'Signed-in donors can follow their collection requests and appointments.' },
  { icon: Globe, title: 'Community programs', desc: 'Find published events and register to participate.' },
];

export default function Home() {
  const reduceMotion = useReducedMotion();
  const [stats,setStats] = useState(null);
  useEffect(()=>{let active=true;getStats().then(d=>{if(active&&d.success)setStats(d.stats);}).catch(()=>{});return()=>{active=false;};},[]);
  return (
    <div className="hh-home overflow-hidden">
      {/* HERO */}
      <section className="hh-hero">
        <div className="hh-hero-sheen" aria-hidden="true" />
        <div className="hh-hero-grid max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="hh-hero-content"
          >
            <div className="hh-hero-impact">
              <Heart size={15} fill="currentColor" /> Community service, together
            </div>
            <h1 className="hh-hero-heading">
              Every Act of<br className="hh-wide-break" /> <span>Kindness</span><br /> Creates a Ripple
            </h1>
            <p className="hh-hero-description">
              Helping Hands connects compassionate individuals with people in need through blood donation, food programs, and volunteer initiatives across India.
            </p>
            <div className="hh-hero-actions">
              <Link to="/donate" className="btn-primary hh-hero-donate flex items-center justify-center gap-2">
                <Heart className="w-5 h-5 fill-white" /> Donate Now
              </Link>
              <Link to="/volunteer" className="btn-ghost hh-hero-volunteer flex items-center justify-center gap-2">
                Become a Volunteer <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="hh-hero-trust">
              <span><Shield className="w-4 h-4" /> Verified payment records</span>
              <span>Volunteer coordination</span>
              <span>🔒 Secure Payments</span>
            </div>
          </motion.div>
          <HeroArtwork />
        </div>
        <div className="hh-scroll-cue" aria-hidden="true"><ChevronDown size={23} /></div>
      </section>

      {/* STATS */}
      <StatsCounter />

      {/* PROGRAMS */}
      <section className="hh-program-section py-24 bg-white dark:bg-gray-950 mesh-bg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <span className="text-crimson-500 font-semibold text-sm uppercase tracking-widest">What We Do</span>
            <h2 className="section-title mt-3 mb-4">Our Programs</h2>
            <p className="section-subtitle mx-auto">Four pillars of our social mission — each designed for maximum impact and community reach.</p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {programs.map((p, i) => (
              <motion.div
                key={p.title}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                whileHover={{ y: -8, scale: 1.02 }}
                className="glass-card hh-program-card p-7 group cursor-pointer card-3d"
              >
                <div className={`hh-program-icon w-14 h-14 rounded-2xl bg-gradient-to-br ${p.color} flex items-center justify-center mb-5 shadow-lg group-hover:scale-110 transition-transform duration-300`}>
                  <p.icon className="w-7 h-7 text-white" />
                </div>
                <h3 className="font-display font-semibold text-xl text-gray-900 dark:text-white mb-3">{p.title}</h3>
                <p className="text-gray-500 dark:text-gray-400 text-sm leading-relaxed mb-5">{p.desc}</p>
                <Link to={p.link} className="text-crimson-500 text-sm font-semibold flex items-center gap-1.5 group-hover:gap-3 transition-all">
                  Learn more <ArrowRight className="w-4 h-4" />
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* WHY US */}
      <section className="hh-why-section py-24 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <motion.div
              initial={{ opacity: 0, x: -40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <span className="text-ocean-500 font-semibold text-sm uppercase tracking-widest">Why Choose Us</span>
              <h2 className="section-title mt-3 mb-6">Built for transparent community service</h2>
              <p className="text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
                Every contribution matters. Helping Hands connects donors, volunteers and community programs with trackable requests and published events.
              </p>
              <div className="space-y-6">
                {whyUs.map((w, i) => (
                  <motion.div key={w.title} initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.15 }} className="flex gap-4">
                    <div className="w-12 h-12 rounded-xl bg-ocean-100 dark:bg-ocean-950 flex items-center justify-center shrink-0">
                      <w.icon className="w-6 h-6 text-ocean-600 dark:text-ocean-400" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-gray-900 dark:text-white mb-1">{w.title}</h4>
                      <p className="text-gray-500 dark:text-gray-400 text-sm">{w.desc}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
              <div className="mt-8 flex gap-4">
                <Link to="/donate" className="btn-primary">Start Donating</Link>
                <Link to="/events" className="btn-ghost">View Events</Link>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="relative"
            >
              <div className="grid grid-cols-2 gap-4">
                {[
                  { label: 'Upcoming events', value: stats?.upcomingEvents ?? '—', color: 'bg-crimson-500' },
                  { label: 'Approved volunteers', value: stats?.volunteers ?? '—', color: 'bg-ocean-500' },
                  { label: 'Completed events', value: stats?.completedEvents ?? '—', color: 'bg-amber-500' },
                  { label: 'Completed collections', value: stats?.completedCollections ?? '—', color: 'bg-green-500' },
                ].map((item, i) => (
                  <motion.div
                    key={item.label}
                    whileHover={{ scale: 1.05 }}
                    className="glass-card p-6 text-center"
                  >
                    <div className={`text-3xl font-display font-bold mb-1 ${item.color.replace('bg-', 'text-')}`}>{item.value}</div>
                    <div className="text-sm text-gray-500 dark:text-gray-400">{item.label}</div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* CTA BANNER */}
      <section className="hh-cta py-20 bg-gradient-to-r from-crimson-600 via-crimson-500 to-rose-500 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-0 w-full h-full" style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 50%, white 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
        </div>
        <div className="max-w-4xl mx-auto px-4 text-center relative">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="font-display text-4xl md:text-5xl font-bold text-white mb-5"
          >
            Ready to Make a Difference?
          </motion.h2>
          <p className="text-crimson-100 text-lg mb-10">Join our community of donors and volunteers to help change lives.</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link to="/donate" className="bg-white text-crimson-600 font-bold px-9 py-4 rounded-xl hover:bg-crimson-50 transition-colors shadow-xl hover:-translate-y-1 duration-200 inline-block">
              Donate Now
            </Link>
            <Link to="/volunteer" className="border-2 border-white text-white font-bold px-9 py-4 rounded-xl hover:bg-white/10 transition-colors inline-block">
              Volunteer Today
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

