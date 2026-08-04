import React, { useState } from 'react';

export default function SvgChart({ data }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  // Default mock fallback values to display immediate results
  const chartData = data && data.length > 0 ? data : [
    { label: 'Mon', in: 50, out: 12 },
    { label: 'Tue', in: 30, out: 45 },
    { label: 'Wed', in: 120, out: 80 },
    { label: 'Thu', in: 45, out: 65 },
    { label: 'Fri', in: 85, out: 20 },
    { label: 'Sat', in: 10, out: 15 },
    { label: 'Sun', in: 0, out: 5 }
  ];

  const width = 600;
  const height = 240;
  const paddingLeft = 40;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 30;

  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  // Find max value in data to scale coordinates
  const maxVal = Math.max(
    ...chartData.map((d) => Math.max(d.in, d.out, 10))
  ) * 1.15; // 15% padding on top

  // Helper coordinate calculators
  const getX = (index) => {
    return paddingLeft + (index / (chartData.length - 1)) * chartWidth;
  };

  const getY = (val) => {
    return height - paddingBottom - (val / maxVal) * chartHeight;
  };

  // Compile points for SVG lines
  const pointsIn = chartData.map((d, i) => `${getX(i)},${getY(d.in)}`).join(' ');
  const pointsOut = chartData.map((d, i) => `${getX(i)},${getY(d.out)}`).join(' ');

  const handleMouseMove = (e, index) => {
    const rect = e.target.getBoundingClientRect();
    setHoveredIndex(index);
    setTooltipPos({
      x: e.clientX - rect.left + getX(index) - 50,
      y: getY(Math.max(chartData[index].in, chartData[index].out)) - 60
    });
  };

  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: '600px', margin: '0 auto' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        
        {/* 1. Grid Lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((p, i) => {
          const y = paddingTop + p * chartHeight;
          const labelVal = Math.round(maxVal * (1 - p));
          return (
            <g key={i}>
              <line 
                x1={paddingLeft} 
                y1={y} 
                x2={width - paddingRight} 
                y2={y} 
                stroke="#e5e7eb" 
                strokeWidth={1} 
                strokeDasharray="4 4"
              />
              <text 
                x={paddingLeft - 10} 
                y={y + 4} 
                fill="#9ca3af" 
                fontSize={10} 
                textAnchor="end"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        {/* 2. X-Axis Labels */}
        {chartData.map((d, i) => {
          const x = getX(i);
          return (
            <text 
              key={i} 
              x={x} 
              y={height - 8} 
              fill="#9ca3af" 
              fontSize={11} 
              textAnchor="middle"
            >
              {d.label}
            </text>
          );
        })}

        {/* 3. Stock IN Trend Line (Green) */}
        <polyline
          fill="none"
          stroke="var(--accent-success)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsIn}
        />

        {/* 4. Stock OUT Trend Line (Red) */}
        <polyline
          fill="none"
          stroke="var(--accent-danger)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsOut}
        />

        {/* 5. Interactive Points & Hover Areas */}
        {chartData.map((d, i) => {
          const x = getX(i);
          const yIn = getY(d.in);
          const yOut = getY(d.out);
          const isHovered = hoveredIndex === i;

          return (
            <g key={i}>
              {/* Pulse dots on hover */}
              {isHovered && (
                <>
                  <circle cx={x} cy={yIn} r={8} fill="var(--accent-success)" fillOpacity={0.2} />
                  <circle cx={x} cy={yOut} r={8} fill="var(--accent-danger)" fillOpacity={0.2} />
                </>
              )}
              <circle cx={x} cy={yIn} r={4} fill="var(--accent-success)" stroke="#ffffff" strokeWidth={1.5} />
              <circle cx={x} cy={yOut} r={4} fill="var(--accent-danger)" stroke="#ffffff" strokeWidth={1.5} />

              {/* Invisible touch/hover slice card targets */}
              <rect
                x={x - 20}
                y={paddingTop}
                width={40}
                height={chartHeight}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handleMouseMove(e, i)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
            </g>
          );
        })}
      </svg>

      {/* 6. Chart Tooltip Overlay */}
      {hoveredIndex !== null && (
        <div style={{
          position: 'absolute',
          left: `${tooltipPos.x}px`,
          top: `${tooltipPos.y}px`,
          backgroundColor: '#1f2937',
          color: '#ffffff',
          padding: '8px 12px',
          borderRadius: '6px',
          fontSize: '11px',
          boxShadow: 'var(--shadow-lg)',
          pointerEvents: 'none',
          zIndex: 10,
          whiteSpace: 'nowrap'
        }}>
          <div style={{ fontWeight: '600', marginBottom: '4px', borderBottom: '1px solid #374151', paddingBottom: '2px' }}>
            {chartData[hoveredIndex].label} Movements
          </div>
          <div style={{ color: 'var(--accent-success)', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span>Stock In:</span> <strong>+{chartData[hoveredIndex].in}</strong>
          </div>
          <div style={{ color: 'var(--accent-danger)', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span>Stock Out:</span> <strong>-{chartData[hoveredIndex].out}</strong>
          </div>
        </div>
      )}
    </div>
  );
}
