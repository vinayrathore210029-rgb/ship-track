import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { 
  Truck, 
  MapPin, 
  Search, 
  Compass, 
  Loader2, 
  User, 
  Phone, 
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight
} from 'lucide-react';

const BACKEND_URL = 'http://localhost:5001';

export default function App() {
  const [searchId, setSearchId] = useState('');
  const [shipment, setShipment] = useState(null);
  const [searching, setSearching] = useState(false);
  const [socket, setSocket] = useState(null);
  const [error, setError] = useState('');

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const polylineRef = useRef(null);

  // Connect to global socket on mount
  useEffect(() => {
    const s = io(BACKEND_URL);
    setSocket(s);

    s.on('connect', () => {
      console.log('Customer client connected to socket server:', s.id);
    });

    return () => {
      s.disconnect();
    };
  }, []);

  // Listen to live updates if tracking a shipment
  useEffect(() => {
    if (!socket || !shipment) return;

    const handleStream = (data) => {
      // data: { lat, lng, timestamp }
      console.log('📍 Client received live driver location:', data);

      setShipment(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          currentLocation: { lat: data.lat, lng: data.lng }
        };
      });

      // Move marker on map
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng([data.lat, data.lng]);
        
        // Redraw route polyline
        if (destMarkerRef.current && polylineRef.current) {
          const destLoc = destMarkerRef.current.getLatLng();
          polylineRef.current.setLatLngs([[data.lat, data.lng], destLoc]);
        }
      }
    };

    socket.on('live-location-stream', handleStream);

    return () => {
      socket.off('live-location-stream', handleStream);
    };
  }, [socket, shipment]);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchId.trim()) return;

    setError('');
    setSearching(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/shipments/track/${searchId.trim()}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Tracking ID not found');
      }

      setShipment(data);

      // Join the room for this shipment
      if (socket) {
        socket.emit('join-shipment', data._id);
      }
    } catch (err) {
      setError(err.message);
      setShipment(null);
    } finally {
      setSearching(false);
    }
  };

  // Setup Leaflet map when shipment is loaded
  useEffect(() => {
    if (!shipment || !mapContainerRef.current) return;

    const destination = [shipment.destinationCoords.lat, shipment.destinationCoords.lng];
    const driverCoords = (shipment.currentLocation && shipment.currentLocation.lat)
      ? [shipment.currentLocation.lat, shipment.currentLocation.lng]
      : [28.6139, 77.2090]; // start hub

    const map = window.L.map(mapContainerRef.current).setView(driverCoords, 13);
    mapInstanceRef.current = map;

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    mapContainerRef.current.classList.add('dark-map');

    // Add Destination Marker
    const destIcon = window.L.divIcon({
      html: `<div class="h-8 w-8 rounded-full bg-rose-600 border-2 border-slate-900 flex items-center justify-center text-white shadow-lg shadow-rose-600/40">📍</div>`,
      className: 'dest-ico',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
    destMarkerRef.current = window.L.marker(destination, { icon: destIcon })
      .bindPopup(`<b>Destination Address</b><br/>${shipment.destinationAddress}`)
      .addTo(map);

    // Add Driver Marker
    const driverIcon = window.L.divIcon({
      html: `
        <div class="relative flex items-center justify-center">
          <div class="h-9 w-9 rounded-full bg-indigo-600 border-2 border-slate-900 flex items-center justify-center text-white shadow-lg shadow-indigo-600/50 animate-pulse">
            🚚
          </div>
          <div class="absolute -top-0.5 -right-0.5 h-3 w-3 bg-emerald-455 border-2 border-slate-950 rounded-full animate-ping"></div>
        </div>
      `,
      className: 'driver-live-ico',
      iconSize: [36, 36],
      iconAnchor: [18, 18]
    });
    driverMarkerRef.current = window.L.marker(driverCoords, { icon: driverIcon })
      .bindPopup(`<b>Driver is live streaming GPS</b>`)
      .addTo(map).openPopup();

    // Polyline connector
    polylineRef.current = window.L.polyline([driverCoords, destination], {
      color: '#6366f1',
      weight: 4,
      opacity: 0.8,
      dashArray: '8, 8'
    }).addTo(map);

    // Fit bounds to show both
    const bounds = window.L.latLngBounds([driverCoords, destination]);
    map.fitBounds(bounds, { padding: [50, 50] });

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        driverMarkerRef.current = null;
        destMarkerRef.current = null;
        polylineRef.current = null;
      }
    };
  }, [shipment?._id]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      
      {/* Header */}
      <header className="border-b border-slate-900 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50 px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-600 p-2 rounded-xl text-white shadow-lg shadow-indigo-600/35">
            <Truck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent font-outfit">
              ShipTrack Live
            </h1>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Customer Package Tracker</p>
          </div>
        </div>
        <div className="text-xs text-slate-500 font-semibold hidden sm:block">
          24/7 Operations Radar
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto flex flex-col gap-6 justify-center">
        
        {/* Search Header */}
        <div className="max-w-xl mx-auto w-full bg-slate-900/60 border border-slate-800 rounded-3xl p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-xl font-bold font-outfit text-white mb-2 text-center">Track Your Package Live</h2>
          <p className="text-slate-450 text-xs text-center mb-6">Enter your unique 8-character tracking ID below to check active progress logs and watch live delivery routes.</p>
          
          <form onSubmit={handleSearch} className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="ST-XXXXXX (e.g. ST-482015)"
                required
                value={searchId}
                onChange={e => setSearchId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-11 pr-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition font-mono uppercase placeholder:normal-case"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white px-6 rounded-xl text-xs font-bold transition flex items-center gap-2 disabled:opacity-50"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Track Order'}
            </button>
          </form>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-300 px-4 py-3 rounded-xl flex items-center gap-3 text-xs mt-4 animate-fadeIn">
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Display live results */}
        {shipment && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-fadeIn mt-4">
            
            {/* Shipment details and timeline (5 columns) */}
            <div className="lg:col-span-5 space-y-6">
              
              {/* Info Card */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm space-y-5">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Tracking Code</span>
                    <h3 className="text-lg font-bold font-mono text-white mt-0.5">{shipment.trackingId}</h3>
                  </div>
                  <span className={`inline-block px-3 py-1 rounded-full text-[10px] uppercase font-bold border ${
                    shipment.status === 'delivered' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                    shipment.status === 'in-transit' ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' :
                    'bg-amber-500/10 text-amber-400 border-amber-500/20'
                  }`}>
                    {shipment.status}
                  </span>
                </div>

                <div className="space-y-4 border-t border-slate-850 pt-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Deliver to Name</span>
                    <span className="font-bold text-slate-200 mt-0.5 block">{shipment.recipientName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Recipient Address</span>
                    <span className="text-slate-350 mt-0.5 block">{shipment.destinationAddress}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Assigned Driver Contact</span>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="bg-indigo-500/10 p-1.5 rounded-lg border border-indigo-500/20 text-indigo-400">
                        <User className="h-3.5 w-3.5" />
                      </div>
                      <span className="font-semibold text-slate-300">{shipment.assignedDriver?.name || 'Assigned Driver'}</span>
                    </div>
                    {shipment.assignedDriver?.phone && (
                      <div className="flex items-center gap-2 mt-1.5 pl-0.5 text-slate-400">
                        <Phone className="h-3.5 w-3.5 text-slate-500" />
                        <span>{shipment.assignedDriver?.phone}</span>
                      </div>
                    )}
                  </div>
                  {shipment.parcelType && (
                    <div className="border-t border-slate-850 pt-4 space-y-3">
                      <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        📦 Parcel Information
                      </span>
                      <div className="grid grid-cols-2 gap-3 text-[11px] bg-slate-950/50 p-3 rounded-xl border border-slate-850/50">
                        <div>
                          <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Type</span>
                          <span className="font-bold text-slate-200">{shipment.parcelType}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Weight</span>
                          <span className="font-bold text-slate-200">{shipment.parcelWeight} kg</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Size</span>
                          <span className="font-bold text-slate-200">{shipment.parcelSize}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Declared Value</span>
                          <span className="font-bold text-indigo-400">₹{shipment.parcelValue}</span>
                        </div>
                        <div className="col-span-2 border-t border-slate-850/40 pt-2 mt-1">
                          <span className="text-slate-500 block text-[9px] uppercase tracking-wider">Contents Description</span>
                          <span className="text-slate-300 block italic mt-0.5">"{shipment.parcelDescription}"</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Show delivery proof photo when delivered */}
                {shipment.status === 'delivered' && shipment.deliveryProofUrl && (
                  <div className="border-t border-slate-850 pt-4">
                    <span className="text-slate-500 block text-xs font-semibold mb-2">Proof of Safe Handover</span>
                    <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 group">
                      <img 
                        src={shipment.deliveryProofUrl} 
                        alt="Proof of Delivery" 
                        className="w-full h-32 object-cover transition duration-300 group-hover:scale-105" 
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent flex items-end p-3">
                        <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Package Delivered Safely
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Status Timeline */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm space-y-4">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider font-outfit">
                  Activity Timeline
                </h4>
                <div className="relative pl-6 border-l border-slate-800 space-y-6">
                  {shipment.statusLogs?.slice().reverse().map((log, index) => {
                    const isLatest = index === 0;
                    return (
                      <div key={index} className="relative animate-fadeIn">
                        {/* Dot indicator */}
                        <span className={`absolute -left-[31px] top-0.5 h-4.5 w-4.5 rounded-full ${
                          isLatest ? 'bg-indigo-650 border-2 border-indigo-400 shadow-md shadow-indigo-500/50 scale-110' : 'bg-slate-800 border-2 border-slate-950'
                        } flex items-center justify-center text-[10px]`}>
                          {log.status === 'delivered' ? '✓' : ''}
                        </span>
                        <div className="text-xs">
                          <div className="flex justify-between items-baseline gap-4">
                            <span className={`font-bold capitalize ${isLatest ? 'text-indigo-400' : 'text-slate-300'}`}>{log.status}</span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-slate-450 text-[11px] mt-1">{log.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* Map widget (7 columns) */}
            <div className="lg:col-span-7 bg-slate-900/60 border border-slate-800 rounded-3xl p-4 flex flex-col h-[525px] overflow-hidden">
              <div className="flex items-center gap-2 mb-3 px-2">
                <Compass className="h-5 w-5 text-indigo-400" />
                <h3 className="text-base font-bold font-outfit text-white">Live Tracking Route</h3>
              </div>
              <div ref={mapContainerRef} className="flex-1 w-full rounded-2xl border border-slate-850 overflow-hidden z-0"></div>
            </div>

          </div>
        )}

      </main>

      <footer className="border-t border-slate-900 bg-slate-950/60 py-6 text-center text-xs text-slate-650 mt-12">
        © 2026 ShipTrack Logistics. All live data maps are simulated for presentation.
      </footer>

    </div>
  );
}
