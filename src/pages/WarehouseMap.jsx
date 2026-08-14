import React, { useState, useEffect, useRef, useContext } from 'react';
import { MapPin, RefreshCw, Layers, Compass, Package, AlertTriangle } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';

// Helper to load Leaflet asynchronously
const loadLeafletAssets = () => {
  return new Promise((resolve) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    // Load CSS
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);

    // Load Script
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => {
      resolve(window.L);
    };
    document.body.appendChild(script);
  });
};

export default function WarehouseMap() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [mapReady, setMapReady] = useState(false);

  // Data States
  const [warehouses, setWarehouses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [selectedWhId, setSelectedWhId] = useState(null);

  // Map Refs
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef({});

  useEffect(() => {
    fetchDataAndInitMap();
    
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const fetchDataAndInitMap = async () => {
    try {
      setLoading(true);
      const [whs, bts] = await Promise.all([
        db.getWarehouses(),
        db.getAllBatches()
      ]);

      setWarehouses(whs);
      setBatches(bts);

      // Load Leaflet libraries
      const L = await loadLeafletAssets();
      setMapReady(true);

      // Wait a tick for container element ref rendering
      setTimeout(() => {
        initLeafletMap(L, whs, bts);
      }, 100);

    } catch (err) {
      showToast('Map initialization failure: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const initLeafletMap = (L, whs, bts) => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Define standard map coordinates fallback (Telangana Center coordinates since regional hubs are Hyderabad, Khammam, Warangal)
    const map = L.map(mapContainerRef.current, {
      zoomControl: false
    }).setView([17.5, 79.2], 8);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Setup Leaflet standard Icon URL mapping bypass
    const defaultIcon = L.icon({
      iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
      iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
      shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });

    const markers = {};

    whs.forEach(wh => {
      if (!wh.latitude || !wh.longitude) return;

      const whBatches = bts.filter(b => b.warehouse_id === wh.id);
      const totalUnits = whBatches.reduce((sum, b) => sum + b.quantity, 0);
      const uniqueSKUs = [...new Set(whBatches.map(b => b.product_id))].length;
      const lowStockSKUs = [...new Set(whBatches.filter(b => b.quantity < 10).map(b => b.products?.product_name))].filter(Boolean);

      const popupHtml = `
        <div style="font-family: sans-serif; min-width: 200px; padding: 4px;">
          <h4 style="margin: 0 0 4px 0; font-size: 13px; color: var(--text-primary); font-weight: 700;">📍 ${wh.warehouse_name}</h4>
          <p style="margin: 0 0 8px 0; font-size: 10px; color: var(--text-muted);">${wh.address || 'No Address'}, ${wh.city || ''}</p>
          
          <div style="display: flex; flex-direction: column; gap: 4px; border-top: 1px solid #f3f4f6; paddingTop: 8px; margin-top: 6px; font-size: 11px;">
            <div style="display: flex; justify-content: space-between;">
              <span style="color:#6b7280;">Total Inventory:</span>
              <strong style="color:var(--text-primary);">${totalUnits} units</strong>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color:#6b7280;">Catalog SKUs:</span>
              <strong style="color:var(--text-primary);">${uniqueSKUs} products</strong>
            </div>
            ${lowStockSKUs.length > 0 ? `
              <div style="margin-top: 6px; padding: 6px; border-radius: 4px; background-color: var(--accent-danger-bg); border: 1px solid var(--accent-danger); color: var(--accent-danger); font-size: 9px;">
                <strong>⚠️ Low Stock items:</strong> ${lowStockSKUs.join(', ')}
              </div>
            ` : ''}
          </div>
        </div>
      `;

      const marker = L.marker([parseFloat(wh.latitude), parseFloat(wh.longitude)], { icon: defaultIcon })
        .addTo(map)
        .bindPopup(popupHtml);

      marker.on('click', () => {
        setSelectedWhId(wh.id);
      });

      markers[wh.id] = marker;
    });

    mapInstanceRef.current = map;
    markersRef.current = markers;
  };

  const handleFocusWarehouse = (wh) => {
    if (!mapInstanceRef.current || !wh.latitude || !wh.longitude) return;
    
    setSelectedWhId(wh.id);
    mapInstanceRef.current.setView([parseFloat(wh.latitude), parseFloat(wh.longitude)], 13, {
      animate: true,
      duration: 1.0
    });

    const marker = markersRef.current[wh.id];
    if (marker) {
      marker.openPopup();
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', height: 'calc(100vh - 130px)', alignItems: 'stretch' }}>
      
      {/* Left panel: Warehouse Index list */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px', overflowY: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Regional Warehouses</h3>
          <button className="btn" onClick={fetchDataAndInitMap} style={{ padding: '6px' }} title="Refresh Map View">
            <RefreshCw size={14} />
          </button>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <RefreshCw size={20} className="spin" color="var(--text-secondary)" />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', flexGrow: 1, paddingRight: '4px' }}>
            {warehouses.map((wh) => {
              const whBatches = batches.filter(b => b.warehouse_id === wh.id);
              const qty = whBatches.reduce((sum, b) => sum + b.quantity, 0);
              const isSelected = selectedWhId === wh.id;

              return (
                <div
                  key={wh.id}
                  onClick={() => handleFocusWarehouse(wh)}
                  style={{
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid ' + (isSelected ? 'var(--text-primary)' : 'var(--border-color)'),
                    backgroundColor: isSelected ? 'rgba(31, 41, 55, 0.02)' : 'white',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MapPin size={13} color={isSelected ? 'var(--accent-primary)' : 'var(--text-secondary)'} />
                    {wh.warehouse_name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {wh.address ? `${wh.address}, ${wh.city}` : 'No Address Coordinates'}
                  </div>

                  {wh.latitude && (
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'monospace' }}>
                      Coords: {parseFloat(wh.latitude).toFixed(4)}, {parseFloat(wh.longitude).toFixed(4)}
                    </div>
                  )}
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontSize: '11px', borderTop: '1px solid #f3f4f6', paddingTop: '8px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Inventory: <strong>{qty}</strong> units</span>
                    {whBatches.some(b => b.quantity < 10) && (
                      <span style={{ color: 'var(--accent-danger)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <AlertTriangle size={10} /> Low Stock
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right panel: OSM Map viewport */}
      <div className="card" style={{ padding: 0, position: 'relative', overflow: 'hidden' }}>
        {loading && (
          <div style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(255, 255, 255, 0.8)'
          }}>
            <RefreshCw size={24} className="spin" color="var(--text-secondary)" />
          </div>
        )}
        <div ref={mapContainerRef} style={{ height: '100%', width: '100%' }}></div>
      </div>

    </div>
  );
}
