import { useInView } from 'react-intersection-observer';
import CountUp from 'react-countup';
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { getStats } from '../utils/api';

export default function StatsCounter() {
  const [data, setData] = useState(null);
  useEffect(() => { let active = true; getStats().then(r => { if (active && r.success) setData(r.stats); }).catch(() => {}); return () => { active = false; }; }, []);
  const stats = [
    { value: data?.totalDonations, label: 'Verified donations', color: 'from-crimson-500 to-rose-400', emoji: '❤️' },
    { value: data?.totalAmount, label: 'Funds received (₹)', color: 'from-red-600 to-crimson-400', emoji: '💝' },
    { value: data?.requests, label: 'Donation requests', color: 'from-amber-500 to-orange-400', emoji: '🍱' },
    { value: data?.volunteers, label: 'Volunteer registrations', color: 'from-ocean-500 to-blue-400', emoji: '🤝' },
  ];
  const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.3 });

  return (
    <section ref={ref} className="py-20 bg-gray-950 relative overflow-hidden">
      {/* Background glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/4 w-64 h-64 bg-crimson-600/10 rounded-full blur-3xl -translate-y-1/2" />
        <div className="absolute top-1/2 right-1/4 w-64 h-64 bg-ocean-600/10 rounded-full blur-3xl -translate-y-1/2" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
          {stats.map((s, i) => (
            <motion.div
              key={s.label}
              initial={{ opacity: 0, y: 30 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.15, duration: 0.6 }}
              className="text-center"
            >
              <div className="text-4xl mb-3">{s.emoji}</div>
              <div className={`text-4xl md:text-5xl font-display font-bold bg-gradient-to-r ${s.color} bg-clip-text text-transparent mb-1`}>
                {s.value == null ? '—' : inView ? <CountUp end={s.value} duration={2.5} separator="," decimals={s.label.includes('₹') ? 2 : 0} /> : '—'}
              </div>
              <p className="text-gray-400 text-sm font-medium">{s.label}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

