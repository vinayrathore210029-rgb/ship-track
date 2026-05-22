import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { NavLink, Routes, Route, Navigate, Outlet, useNavigate, useLocation, useOutletContext } from 'react-router-dom';
import { 
  Truck, 
  MapPin, 
  Plus, 
  UserPlus, 
  Compass, 
  Clock, 
  CheckCircle2, 
  Loader2, 
  User, 
  Phone, 
  FileText, 
  AlertCircle,
  Map as MapIcon,
  LogOut,
  LayoutDashboard,
  Users,
  Layers,
  MapPinOff,
  Signal,
  ArrowLeft,
  Mail
} from 'lucide-react';

const BACKEND_URL = 'http://localhost:5000';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminToken, setAdminToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // App-wide state
  const [drivers, setDrivers] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [metrics, setMetrics] = useState({
    totalDrivers: 0,
    totalShipments: 0,
    deliveredShipments: 0,
    pendingShipments: 0
  });

  const [socket, setSocket] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Check authentication on mount
  useEffect(() => {
    const token = localStorage.getItem('shiptrack_admin_token');
    if (token) {
      setIsAuthenticated(true);
      setAdminToken(token);
    }
  }, []);

  // Socket Connection Setup (only if authenticated)
  useEffect(() => {
    if (!isAuthenticated) return;

    const newSocket = io(BACKEND_URL);
    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('Admin connected to WebSocket server:', newSocket.id);
    });

    newSocket.on('driver-location-changed', (data) => {
      // Update driver positions in state
      setDrivers(prev => prev.map(d => {
        if (d._id === data.driverId) {
          return {
            ...d,
            status: data.shipmentId ? 'on-delivery' : 'online',
            currentLocation: { lat: data.lat, lng: data.lng, updatedAt: data.timestamp }
          };
        }
        return d;
      }));

      // Update shipment positions in state
      setShipments(prev => prev.map(s => {
        const sDriverId = s.assignedDriver?._id || s.assignedDriver;
        if (sDriverId === data.driverId && s.status === 'in-transit') {
          return {
            ...s,
            currentLocation: { lat: data.lat, lng: data.lng }
          };
        }
        return s;
      }));

      // Re-fetch analytics metrics in background
      fetchMetrics();
    });

    return () => {
      newSocket.disconnect();
    };
  }, [isAuthenticated]);

  // Fetch metrics
  const fetchMetrics = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/analytics`);
      const data = await response.json();
      if (response.ok) {
        setMetrics(data);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    }
  };

  // Fetch initial data
  const fetchData = async () => {
    if (!isAuthenticated) return;
    try {
      setLoading(true);
      const [resDrivers, resShipments] = await Promise.all([
        fetch(`${BACKEND_URL}/api/drivers`).then(res => res.json()),
        fetch(`${BACKEND_URL}/api/shipments`).then(res => res.json())
      ]);
      setDrivers(resDrivers);
      setShipments(resShipments);
      await fetchMetrics();
    } catch (err) {
      console.error('Fetch error:', err);
      showError('Could not connect to backend. Make sure the server is running on port 5000.');
    } finally {
      setLoading(false);
    }
  };

  const location = useLocation();
  useEffect(() => {
    fetchData();
  }, [isAuthenticated, location.pathname]);

  // Flash messages helper
  const showSuccess = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 5000);
  };
  const showError = (msg) => {
    setError(msg);
    setTimeout(() => setError(''), 5000);
  };

  // Handle Login
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Invalid credentials');
      }
      localStorage.setItem('shiptrack_admin_token', data.token);
      setAdminToken(data.token);
      setIsAuthenticated(true);
      showSuccess('Logged in successfully!');
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoginLoading(false);
    }
  };

  // Handle Logout
  const handleLogout = () => {
    localStorage.removeItem('shiptrack_admin_token');
    setIsAuthenticated(false);
    setAdminToken('');
    setEmail('');
    setPassword('');
  };

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={
        isAuthenticated ? <Navigate to="/dashboard" replace /> : (
          <LoginComponent
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            handleLogin={handleLogin}
            loginError={loginError}
            loginLoading={loginLoading}
          />
        )
      } />
      <Route element={
        <AdminLayout
          isAuthenticated={isAuthenticated}
          handleLogout={handleLogout}
          loading={loading}
          error={error}
          success={success}
          metrics={metrics}
          drivers={drivers}
          shipments={shipments}
          fetchData={fetchData}
          showSuccess={showSuccess}
          showError={showError}
        />
      }>
        <Route path="/dashboard" element={<DashboardMetricsView />} />
        <Route path="/onboard-driver" element={<AddDriverView />} />
        <Route path="/new-shipment" element={<CreateShipmentView />} />
        <Route path="/all-shipments" element={<AllShipmentsView />} />
        <Route path="/live-fleet-map" element={<FleetMapView />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function LoginComponent({ email, setEmail, password, setPassword, handleLogin, loginError, loginLoading }) {
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 font-sans relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl"></div>
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl"></div>

      <div className="w-full max-w-md bg-slate-900/60 border border-slate-800 rounded-3xl p-8 backdrop-blur-md shadow-2xl relative z-10 animate-fadeIn premium-glow">
        <div className="flex flex-col items-center mb-8">
          <div className="bg-indigo-600 p-3 rounded-2xl text-white shadow-xl shadow-indigo-600/35 mb-4">
            <Truck className="h-8 w-8 animate-bounce" />
          </div>
          <h1 className="text-2xl font-bold bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent font-outfit text-center">
            ShipTrack Admin Portal
          </h1>
          <p className="text-slate-400 text-xs mt-1 text-center font-medium">Please authenticate to access the dispatch dashboard</p>
        </div>

        {loginError && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-200 px-4 py-3 rounded-xl flex items-center gap-3 text-sm mb-6 animate-fadeIn">
            <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
            <span className="font-semibold">{loginError}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Admin Email</label>
            <input
              type="email"
              placeholder="admin@shiptrack.com"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Password</label>
            <input
              type="password"
              placeholder="••••••••"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
          <button
            type="submit"
            disabled={loginLoading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-semibold py-3 rounded-xl text-sm transition shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2"
          >
            {loginLoading ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : 'Log In to Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}

function AdminLayout({
  isAuthenticated,
  handleLogout,
  loading,
  error,
  success,
  metrics,
  drivers,
  shipments,
  fetchData,
  showSuccess,
  showError
}) {
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const getHeaderTitle = () => {
    const path = location.pathname.substring(1);
    if (!path) return 'Dashboard';
    return path.replace('-', ' ');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex font-sans">
      
      {/* SIDEBAR NAVIGATION */}
      <aside className="w-64 border-r border-slate-800 bg-slate-900/60 backdrop-blur-md flex flex-col justify-between shrink-0">
        <div>
          {/* Logo */}
          <div className="p-6 flex items-center gap-3 border-b border-slate-850">
            <div className="bg-indigo-600 p-2 rounded-xl text-white shadow-lg shadow-indigo-600/30">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent font-outfit leading-tight">
                ShipTrack
              </h1>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Admin Panel</p>
            </div>
          </div>

          {/* Nav Items */}
          <nav className="p-4 space-y-1.5">
            <NavLink
              to="/dashboard"
              className={({ isActive }) =>
                `w-full px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center gap-3 ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-850'
                }`
              }
            >
              <LayoutDashboard className="h-4.5 w-4.5" />
              Metrics Dashboard
            </NavLink>
            <NavLink
              to="/onboard-driver"
              className={({ isActive }) =>
                `w-full px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center gap-3 ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-850'
                }`
              }
            >
              <UserPlus className="h-4.5 w-4.5" />
              Onboard Driver
            </NavLink>
            <NavLink
              to="/new-shipment"
              className={({ isActive }) =>
                `w-full px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center gap-3 ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-850'
                }`
              }
            >
              <Plus className="h-4.5 w-4.5" />
              New Shipment
            </NavLink>
            <NavLink
              to="/all-shipments"
              className={({ isActive }) =>
                `w-full px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center gap-3 ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-850'
                }`
              }
            >
              <Layers className="h-4.5 w-4.5" />
              All Shipments
            </NavLink>
            <NavLink
              to="/live-fleet-map"
              className={({ isActive }) =>
                `w-full px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 flex items-center gap-3 ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20' 
                    : 'text-slate-400 hover:text-white hover:bg-slate-850'
                }`
              }
            >
              <MapIcon className="h-4.5 w-4.5" />
              Live Fleet Map
            </NavLink>
          </nav>
        </div>

        {/* Profile info / Logout */}
        <div className="p-4 border-t border-slate-850 bg-slate-900/40">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-bold">
                A
              </div>
              <div className="truncate max-w-[130px]">
                <p className="text-xs font-bold text-white">Main Admin</p>
                <p className="text-[10px] text-slate-500 truncate">admin@shiptrack.com</p>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full bg-slate-850 hover:bg-red-950/20 hover:text-red-400 border border-slate-800 hover:border-red-900/30 text-slate-400 font-semibold py-2 rounded-xl text-xs transition flex items-center justify-center gap-2"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* MAIN CONTAINER */}
      <div className="flex-1 flex flex-col min-w-0">
        
        {/* TOP BAR */}
        <header className="h-16 border-b border-slate-850 px-8 flex items-center justify-between bg-slate-900/20">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-white font-outfit capitalize">
              {getHeaderTitle()}
            </h2>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />}
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Signal className="h-3 w-3 animate-pulse" /> Connected to central server
            </span>
          </div>
        </header>

        {/* WORKSPACE */}
        <main className="flex-1 p-8 overflow-y-auto max-w-[1600px] w-full mx-auto">
          {/* Flash Messages */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-200 px-4 py-3 rounded-xl flex items-center gap-3 text-sm mb-6 animate-fadeIn">
              <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
              <span className="font-semibold">{error}</span>
            </div>
          )}
          {success && (
            <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-200 px-4 py-3 rounded-xl flex items-center gap-3 text-sm mb-6 animate-fadeIn">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              <span className="font-semibold">{success}</span>
            </div>
          )}

          <Outlet context={{
            drivers,
            shipments,
            metrics,
            loading,
            error,
            success,
            fetchData,
            showSuccess,
            showError
          }} />
        </main>
      </div>
    </div>
  );
}

// =========================================================
// 1. DASHBOARD METRICS VIEW COMPONENT
// =========================================================
function DashboardMetricsView() {
  const { metrics, drivers, shipments } = useOutletContext();
  const navigate = useNavigate();
  // Get active/in-transit shipments
  const activeShipments = shipments.filter(s => s.status !== 'delivered' && s.status !== 'failed');

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Counters Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-gradient-to-br from-slate-900 to-indigo-950/40 border border-slate-800 rounded-3xl p-6 relative overflow-hidden shadow-lg group hover:border-indigo-500/30 transition-all duration-300">
          <div className="absolute top-6 right-6 bg-indigo-500/10 text-indigo-400 p-3 rounded-2xl border border-indigo-500/20 group-hover:scale-110 transition duration-300">
            <Users className="h-6 w-6" />
          </div>
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">Onboarded Drivers</span>
          <h3 className="text-4xl font-extrabold text-white font-outfit mb-4">{metrics.totalDrivers}</h3>
          <button 
            onClick={() => navigate('/onboard-driver')}
            className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1 transition"
          >
            + Register a new driver
          </button>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-emerald-950/40 border border-slate-800 rounded-3xl p-6 relative overflow-hidden shadow-lg group hover:border-emerald-500/30 transition-all duration-300">
          <div className="absolute top-6 right-6 bg-emerald-500/10 text-emerald-400 p-3 rounded-2xl border border-emerald-500/20 group-hover:scale-110 transition duration-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">Completed Deliveries</span>
          <h3 className="text-4xl font-extrabold text-white font-outfit mb-4">{metrics.deliveredShipments}</h3>
          <p className="text-xs text-slate-400 font-medium">Safe drop-offs logged successfully</p>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-amber-950/40 border border-slate-800 rounded-3xl p-6 relative overflow-hidden shadow-lg group hover:border-amber-500/30 transition-all duration-300">
          <div className="absolute top-6 right-6 bg-amber-500/10 text-amber-400 p-3 rounded-2xl border border-amber-500/20 group-hover:scale-110 transition duration-300">
            <Compass className="h-6 w-6" />
          </div>
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">Pending / Active</span>
          <h3 className="text-4xl font-extrabold text-white font-outfit mb-4">{metrics.pendingShipments}</h3>
          <button 
            onClick={() => navigate('/new-shipment')}
            className="text-xs text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 transition"
          >
            + Create package dispatch
          </button>
        </div>
      </div>

      {/* Main Grid: Active Shipments list & Online Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Active Dispatches (7 columns) */}
        <div className="lg:col-span-7 bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm">
          <h3 className="text-base font-bold text-white mb-4 uppercase tracking-wider font-outfit flex items-center gap-2">
            📦 Active Shipments Under Delivery
          </h3>
          {activeShipments.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-800 rounded-2xl">
              <Compass className="h-8 w-8 text-slate-700 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-450 italic">No dispatches in progress.</p>
              <button 
                onClick={() => navigate('/new-shipment')} 
                className="mt-3 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 text-xs px-4 py-2 rounded-xl transition"
              >
                Dispatch First Shipment
              </button>
            </div>
          ) : (
            <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1">
              {activeShipments.map(s => (
                <div key={s._id} className="bg-slate-950 p-4 rounded-2xl border border-slate-850 hover:border-slate-800 transition flex items-center justify-between gap-4">
                  <div className="truncate">
                    <span className="font-mono text-xs font-bold text-indigo-400">{s.trackingId}</span>
                    <h4 className="text-sm font-bold text-white mt-0.5 truncate">To: {s.recipientName}</h4>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{s.destinationAddress}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`inline-block px-3 py-1 rounded-full text-[10px] uppercase font-bold ${
                      s.status === 'in-transit' ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20' :
                      'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    }`}>
                      {s.status}
                    </span>
                    <p className="text-[11px] text-slate-400 mt-2 flex items-center justify-end gap-1">
                      <User className="h-3 w-3 text-slate-500" />
                      {s.assignedDriver?.name || 'Unassigned'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Registered Drivers Status (5 columns) */}
        <div className="lg:col-span-5 bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm">
          <h3 className="text-base font-bold text-white mb-4 uppercase tracking-wider font-outfit flex items-center gap-2">
            👥 Driver Fleet Status
          </h3>
          {drivers.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-800 rounded-2xl">
              <UserPlus className="h-8 w-8 text-slate-700 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-450 italic">No drivers registered.</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
              {drivers.map(d => {
                const isOnline = d.status !== 'offline';
                return (
                  <div key={d._id} className="bg-slate-950 p-4 rounded-2xl border border-slate-850 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 truncate">
                      <div className="h-10 w-10 rounded-full border border-slate-850 bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                        {d.profilePhoto ? (
                          <img src={d.profilePhoto} className="h-full w-full object-cover" alt="Driver" />
                        ) : (
                          <span className="text-sm text-slate-450 font-bold">{d.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="truncate">
                        <h4 className="text-sm font-bold text-white flex items-center gap-2 truncate">
                          {d.name}
                          <span className={`inline-block px-1.5 py-0.5 rounded text-[8px] font-bold ${
                            d.isActive !== false 
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}>
                            {d.isActive !== false ? 'Active' : 'Inactive'}
                          </span>
                        </h4>
                        <p className="text-[11px] text-slate-450 truncate flex items-center gap-1 mt-0.5">
                          <span className="text-slate-500 font-semibold">Vehicle:</span> {d.vehicleNumber || 'N/A'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`h-2.5 w-2.5 rounded-full ${
                        d.status === 'on-delivery' ? 'bg-amber-400 animate-pulse' :
                        d.status === 'online' ? 'bg-emerald-500' :
                        'bg-slate-650'
                      }`}></span>
                      <span className="capitalize text-slate-300 text-xs font-semibold">{d.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =========================================================
// 2. ADD DRIVER VIEW COMPONENT
// =========================================================
function AddDriverView() {
  const { drivers = [], fetchData: onRefresh, showSuccess, showError } = useOutletContext();
  const [isAdding, setIsAdding] = useState(false);
  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverPassword, setDriverPassword] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(false);

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setProfilePhoto(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAddDriver = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/drivers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: driverName,
          email: driverEmail,
          phone: driverPhone,
          password: driverPassword,
          licenseNumber,
          vehicleNumber,
          aadhaarNumber,
          profilePhoto,
          isActive
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to add driver');

      showSuccess(`Driver "${data.name}" onboarded successfully!`);
      setDriverName('');
      setDriverEmail('');
      setDriverPhone('');
      setDriverPassword('');
      setLicenseNumber('');
      setVehicleNumber('');
      setAadhaarNumber('');
      setProfilePhoto('');
      setIsActive(true);
      onRefresh();
      setIsAdding(false);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!isAdding) {
    return (
      <div className="space-y-6 animate-fadeIn">
        {/* Header Block */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-900/40 border border-slate-800 p-6 rounded-3xl backdrop-blur-sm">
          <div>
            <h2 className="text-xl font-bold font-outfit text-white flex items-center gap-2">
              <Users className="h-6 w-6 text-indigo-400" />
              Registered Fleet Drivers
            </h2>
            <p className="text-xs text-slate-400 mt-1">Manage onboarded driver profiles and check their vehicle details, documents, and system statuses.</p>
          </div>
          <button
            onClick={() => setIsAdding(true)}
            className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-semibold px-5 py-3 rounded-2xl text-sm transition shadow-lg shadow-indigo-600/10 flex items-center gap-2"
          >
            <UserPlus className="h-4.5 w-4.5" />
            Onboard New Driver
          </button>
        </div>

        {/* Fleet Grid */}
        {drivers.length === 0 ? (
          <div className="text-center py-20 bg-slate-900/40 border border-dashed border-slate-800 rounded-3xl backdrop-blur-sm">
            <UserPlus className="h-12 w-12 text-slate-700 mx-auto mb-3 animate-pulse" />
            <h3 className="text-base font-bold text-white mb-1">No Drivers Registered</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mb-6">Start building your shipment delivery network by registering your first fleet driver profile.</p>
            <button
              onClick={() => setIsAdding(true)}
              className="bg-indigo-600/15 hover:bg-indigo-600/25 text-indigo-400 border border-indigo-500/20 px-5 py-2.5 rounded-xl text-xs font-semibold transition"
            >
              Onboard First Driver
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {drivers.map((d) => {
              const isOnline = d.status !== 'offline';
              return (
                <div key={d._id} className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 relative overflow-hidden backdrop-blur-sm shadow-lg hover:border-slate-700 transition duration-300 flex flex-col justify-between">
                  {/* Status indicator on top right */}
                  <div className="absolute top-4 right-4 flex items-center gap-1.5 bg-slate-950/80 px-2.5 py-1 rounded-full border border-slate-800">
                    <span className={`h-2 w-2 rounded-full ${
                      d.status === 'on-delivery' ? 'bg-amber-400 animate-pulse' :
                      d.status === 'online' ? 'bg-emerald-500' :
                      'bg-slate-650'
                    }`}></span>
                    <span className="text-[10px] font-bold text-slate-300 capitalize">{d.status}</span>
                  </div>

                  <div>
                    {/* Header: Photo and Info */}
                    <div className="flex items-center gap-4 mb-5">
                      <div className="h-14 w-14 rounded-2xl border border-slate-850 bg-slate-950 flex items-center justify-center overflow-hidden shrink-0">
                        {d.profilePhoto ? (
                          <img src={d.profilePhoto} className="h-full w-full object-cover" alt={d.name} />
                        ) : (
                          <span className="text-lg text-slate-450 font-bold">{d.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="truncate">
                        <h4 className="text-base font-bold text-white flex items-center gap-2 truncate">
                          {d.name}
                        </h4>
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                          d.isActive !== false 
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}>
                          {d.isActive !== false ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>

                    {/* Contact Info */}
                    <div className="space-y-2 text-xs border-t border-slate-850/50 pt-4 mb-5">
                      <div className="flex items-center gap-2 text-slate-300">
                        <Phone className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span className="font-medium">{d.phone}</span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-300 truncate">
                        <Mail className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span className="font-medium truncate">{d.email}</span>
                      </div>
                    </div>
                  </div>

                  {/* Document & Vehicle Badges */}
                  <div className="bg-slate-950/60 rounded-2xl p-4 border border-slate-850 space-y-2.5 text-[11px]">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-semibold uppercase tracking-wider">Vehicle No:</span>
                      <span className="font-mono text-slate-200 font-bold bg-slate-900 px-2 py-0.5 rounded border border-slate-800">{d.vehicleNumber || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-semibold uppercase tracking-wider">License:</span>
                      <span className="font-mono text-slate-350">{d.licenseNumber || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-semibold uppercase tracking-wider">Aadhaar:</span>
                      <span className="font-mono text-slate-350">{d.aadhaarNumber || 'N/A'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto bg-slate-900/60 border border-slate-800 rounded-3xl p-8 backdrop-blur-sm animate-fadeIn">
      {/* Header bar with Back button */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-850">
        <button
          onClick={() => setIsAdding(false)}
          className="flex items-center gap-2 text-slate-400 hover:text-white transition text-xs font-semibold bg-slate-950 px-4 py-2 rounded-xl border border-slate-850"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Fleet List
        </button>
        <span className="text-xs text-indigo-400 font-bold bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20">
          Onboarding Form
        </span>
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="bg-indigo-500/10 text-indigo-400 p-2.5 rounded-2xl border border-indigo-500/20">
          <UserPlus className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold font-outfit text-white">Onboard New Fleet Driver</h2>
          <p className="text-xs text-slate-400">Register driver login accounts to enable real-time GPS mobile tracking.</p>
        </div>
      </div>

      <form onSubmit={handleAddDriver} className="space-y-6">
        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Driver Name</label>
          <input
            type="text"
            placeholder="Rahul Kumar"
            required
            value={driverName}
            onChange={e => setDriverName(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Mobile Phone Number</label>
            <input
              type="tel"
              placeholder="9876543210"
              required
              value={driverPhone}
              onChange={e => setDriverPhone(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Email Address</label>
            <input
              type="email"
              placeholder="rahul@shiptrack.com"
              required
              value={driverEmail}
              onChange={e => setDriverEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">App Password</label>
          <input
            type="password"
            placeholder="••••••••"
            required
            value={driverPassword}
            onChange={e => setDriverPassword(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Driving License Number</label>
            <input
              type="text"
              placeholder="DL-1420110012345"
              required
              value={licenseNumber}
              onChange={e => setLicenseNumber(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Vehicle Number</label>
            <input
              type="text"
              placeholder="HR-26-AB-1234"
              required
              value={vehicleNumber}
              onChange={e => setVehicleNumber(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Aadhaar Number</label>
            <input
              type="text"
              placeholder="1234-5678-9012"
              required
              value={aadhaarNumber}
              onChange={e => setAadhaarNumber(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Driver Status</label>
            <select
              value={isActive ? 'active' : 'inactive'}
              onChange={e => setIsActive(e.target.value === 'active')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Profile Photo Upload</label>
          <div className="flex items-center gap-4 bg-slate-950 p-4 rounded-xl border border-slate-800">
            <div className="h-16 w-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
              {profilePhoto ? (
                <img src={profilePhoto} className="h-full w-full object-cover" alt="Preview" />
              ) : (
                <span className="text-xl text-slate-500">👤</span>
              )}
            </div>
            <div className="flex-1">
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/10 file:text-indigo-400 hover:file:bg-indigo-600/20 file:cursor-pointer cursor-pointer"
              />
              <p className="text-[10px] text-slate-500 mt-1">PNG, JPG, or JPEG formats supported</p>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-semibold py-3 rounded-xl text-sm transition shadow-lg shadow-indigo-600/10 flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <Plus className="h-4.5 w-4.5" />}
          Register Driver Profile
        </button>
      </form>
    </div>
  );
}

// =========================================================
// 3. CREATE SHIPMENT VIEW COMPONENT
// =========================================================
function CreateShipmentView() {
  const { drivers, fetchData: onRefresh, showSuccess, showError } = useOutletContext();
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  
  // Structured Address Fields
  const [village, setVillage] = useState('');
  const [tehsil, setTehsil] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [pincode, setPincode] = useState('');
  
  const [destinationAddress, setDestinationAddress] = useState('');
  const [destLat, setDestLat] = useState('22.7196'); // Default coordinates (Indore Warehouse)
  const [destLng, setDestLng] = useState('75.8577');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [parcelType, setParcelType] = useState('Document');
  const [parcelWeight, setParcelWeight] = useState('');
  const [parcelSize, setParcelSize] = useState('Medium');
  const [parcelDescription, setParcelDescription] = useState('');
  const [parcelValue, setParcelValue] = useState('');
  const [loading, setLoading] = useState(false);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const routeLineRef = useRef(null);

  // Auto-assemble complete address
  useEffect(() => {
    if (village || tehsil || district || state || pincode || fullAddress) {
      const parts = [];
      if (village) parts.push(`Village: ${village}`);
      if (tehsil) parts.push(`Tehsil: ${tehsil}`);
      if (district) parts.push(`District: ${district}`);
      if (state) parts.push(`State: ${state}`);
      if (pincode) parts.push(`Pincode: ${pincode}`);
      if (fullAddress) parts.push(`Landmark: ${fullAddress}`);
      setDestinationAddress(parts.join(', '));
    } else {
      setDestinationAddress('');
    }
  }, [village, tehsil, district, state, pincode, fullAddress]);

  // Debounced Geocoding
  useEffect(() => {
    if (!village && !tehsil && !district && !state) return;

    const queryParts = [village, tehsil, district, state, pincode, 'India'].filter(Boolean);
    const searchQuery = queryParts.join(', ');

    const delayDebounceFn = setTimeout(async () => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&format=json&limit=1`, {
          headers: {
            'User-Agent': 'ShipTrack-App-Admin'
          }
        });
        const data = await response.json();
        if (data && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lng = parseFloat(data[0].lon);
          setDestLat(lat.toFixed(6));
          setDestLng(lng.toFixed(6));
        }
      } catch (err) {
        console.error('Nominatim geocoding error:', err);
      }
    }, 1500);

    return () => clearTimeout(delayDebounceFn);
  }, [village, tehsil, district, state, pincode]);

  // Initialize Map Picker
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const startCoords = [22.7196, 75.8577]; // Indore Warehouse
    const map = window.L.map(mapContainerRef.current).setView(startCoords, 11);
    mapInstanceRef.current = map;

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    mapContainerRef.current.classList.add('dark-map');

    // Indore Warehouse Marker (Origin)
    const warehouseIcon = window.L.divIcon({
      html: `
        <div class="relative flex items-center justify-center">
          <div class="h-8 w-8 rounded-full bg-indigo-650 border-2 border-slate-900 shadow-md shadow-indigo-600/50 flex items-center justify-center text-white text-base">
            🏢
          </div>
        </div>
      `,
      className: 'warehouse-ico',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
    window.L.marker(startCoords, { icon: warehouseIcon })
      .bindPopup('<b>Indore Central Warehouse (Origin)</b>')
      .addTo(map);

    // Interactive picker marker (Destination)
    const destinationIcon = window.L.divIcon({
      html: `
        <div class="relative flex items-center justify-center">
          <div class="h-8 w-8 rounded-full bg-rose-600 border-2 border-slate-900 shadow-md shadow-rose-600/50 flex items-center justify-center text-white">
            📍
          </div>
        </div>
      `,
      className: 'dest-ico',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    const marker = window.L.marker(startCoords, {
      draggable: true,
      icon: destinationIcon
    }).addTo(map);
    markerRef.current = marker;
    marker.bindPopup('Destination Coordinates Picker (Drag to fine-tune)').openPopup();

    marker.on('dragend', function (e) {
      const position = marker.getLatLng();
      setDestLat(position.lat.toFixed(6));
      setDestLng(position.lng.toFixed(6));
    });

    map.on('click', function(e) {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      setDestLat(lat.toFixed(6));
      setDestLng(lng.toFixed(6));
    });

    return () => {
      if (mapInstanceRef.current) {
        if (routeLineRef.current) {
          mapInstanceRef.current.removeLayer(routeLineRef.current);
          routeLineRef.current = null;
        }
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, []);

  // Update Route Polyline
  const updateRouteLine = async (destCoords) => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (routeLineRef.current) {
      map.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }

    const start = [22.7196, 75.8577]; // Indore Warehouse

    // If destination is same as start warehouse, do not draw line
    if (Math.abs(destCoords[0] - start[0]) < 0.0001 && Math.abs(destCoords[1] - start[1]) < 0.0001) {
      map.setView(start, 11);
      return;
    }

    try {
      const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${destCoords[1]},${destCoords[0]}?overview=full&geometries=geojson`);
      const data = await response.json();

      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const routeCoords = data.routes[0].geometry.coordinates.map(coord => [coord[1], coord[0]]);
        const polyline = window.L.polyline(routeCoords, {
          color: '#6366f1',
          weight: 5,
          opacity: 0.85
        }).addTo(map);
        routeLineRef.current = polyline;

        const bounds = window.L.latLngBounds([start, destCoords]);
        map.fitBounds(bounds, { padding: [50, 50] });
      } else {
        throw new Error('No route found in OSRM');
      }
    } catch (err) {
      console.warn('OSRM routing failed, drawing straight fallback line:', err);
      const polyline = window.L.polyline([start, destCoords], {
        color: '#ef4444',
        weight: 3,
        opacity: 0.7,
        dashArray: '8, 8'
      }).addTo(map);
      routeLineRef.current = polyline;

      const bounds = window.L.latLngBounds([start, destCoords]);
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  };

  // Sync Marker position and Route Line when coordinates state changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !destLat || !destLng) return;

    const lat = parseFloat(destLat);
    const lng = parseFloat(destLng);
    if (isNaN(lat) || isNaN(lng)) return;

    const currentLatLng = marker.getLatLng();
    if (currentLatLng.lat.toFixed(6) !== lat.toFixed(6) || currentLatLng.lng.toFixed(6) !== lng.toFixed(6)) {
      marker.setLatLng([lat, lng]);
    }

    updateRouteLine([lat, lng]);
  }, [destLat, destLng]);

  const handleCreateShipment = async (e) => {
    e.preventDefault();
    if (!assignedDriver) {
      showError('Please select a driver to dispatch this shipment.');
      return;
    }

    // Structured Address Validation
    if (!village.trim() || !tehsil.trim() || !district.trim() || !state.trim() || !pincode.trim()) {
      showError('Please fill in all structured address fields (Village, Tehsil, District, State, Pincode).');
      return;
    }
    const pinRegex = /^[0-9]{6}$/;
    if (!pinRegex.test(pincode.trim())) {
      showError('Pincode must be exactly 6 digits.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/shipments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientName,
          recipientPhone,
          destinationAddress,
          destinationCoords: { lat: parseFloat(destLat), lng: parseFloat(destLng) },
          assignedDriver,
          parcelType,
          parcelWeight: parseFloat(parcelWeight),
          parcelSize,
          parcelDescription,
          parcelValue: parseFloat(parcelValue)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to create shipment');

      showSuccess(`Dispatch created successfully! Tracking ID: ${data.trackingId}`);
      setRecipientName('');
      setRecipientPhone('');
      setVillage('');
      setTehsil('');
      setDistrict('');
      setState('');
      setFullAddress('');
      setPincode('');
      setDestinationAddress('');
      setDestLat('22.7196');
      setDestLng('75.8577');
      setAssignedDriver('');
      setParcelType('Document');
      setParcelWeight('');
      setParcelSize('Medium');
      setParcelDescription('');
      setParcelValue('');
      onRefresh();
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-fadeIn">
      
      {/* Input details form (5 columns) */}
      <div className="lg:col-span-5 bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-500/10 text-indigo-400 p-2.5 rounded-2xl border border-indigo-500/20">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-outfit text-white">Create Shipment</h2>
            <p className="text-xs text-slate-400">Fill in recipient information and assign an online driver.</p>
          </div>
        </div>

        <form onSubmit={handleCreateShipment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Recipient Name</label>
              <input
                type="text"
                placeholder="Aman Sharma"
                required
                value={recipientName}
                onChange={e => setRecipientName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Mobile Phone</label>
              <input
                type="tel"
                placeholder="8765432109"
                required
                value={recipientPhone}
                onChange={e => setRecipientPhone(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
              />
            </div>
          </div>

          {/* Structured Indian Rural Address Fields */}
          <div className="space-y-4 bg-slate-950/40 border border-slate-850 rounded-2xl p-4">
            <h3 className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5" /> Destination Address Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Village / Area Name</label>
                <input
                  type="text"
                  placeholder="e.g. Rangwasa"
                  required
                  value={village}
                  onChange={e => setVillage(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Tehsil / Taluka</label>
                <input
                  type="text"
                  placeholder="e.g. Depalpur"
                  required
                  value={tehsil}
                  onChange={e => setTehsil(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">District</label>
                <input
                  type="text"
                  placeholder="e.g. Indore"
                  required
                  value={district}
                  onChange={e => setDistrict(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">State</label>
                <input
                  type="text"
                  placeholder="e.g. Madhya Pradesh"
                  required
                  value={state}
                  onChange={e => setState(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Full Address / Landmark</label>
                <input
                  type="text"
                  placeholder="e.g. Near Shiv Mandir"
                  value={fullAddress}
                  onChange={e => setFullAddress(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Pincode</label>
                <input
                  type="text"
                  placeholder="e.g. 453115"
                  required
                  value={pincode}
                  onChange={e => setPincode(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <p className="text-[10px] text-slate-500 italic">
              ℹ️ Enter accurate village and district details for precise delivery tracking.
            </p>
          </div>

          {/* Location coordinate feedback */}
          <div className="grid grid-cols-2 gap-4 bg-slate-950 p-4 rounded-xl border border-slate-850 text-xs">
            <div>
              <span className="text-slate-500 block">Latitude Picker</span>
              <span className="font-mono text-slate-300 font-bold">{destLat}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Longitude Picker</span>
              <span className="font-mono text-slate-300 font-bold">{destLng}</span>
            </div>
            <div className="col-span-2 text-[10px] text-indigo-400 italic">
              💡 Tip: Click on the map or drag the red marker to fine-tune delivery coordinates.
            </div>
          </div>

          {/* Parcel Details Section */}
          <div className="bg-slate-950/40 border border-slate-850 rounded-2xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-2">
              <span>📦</span> Parcel Details
            </h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Parcel Type</label>
                <select
                  value={parcelType}
                  onChange={e => setParcelType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                >
                  <option value="Document">Document</option>
                  <option value="Electronics">Electronics</option>
                  <option value="Food">Food</option>
                  <option value="Clothing">Clothing</option>
                  <option value="Fragile">Fragile</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Weight (KG)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="2.5"
                  required
                  value={parcelWeight}
                  onChange={e => setParcelWeight(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Parcel Size</label>
                <select
                  value={parcelSize}
                  onChange={e => setParcelSize(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                >
                  <option value="Small">Small</option>
                  <option value="Medium">Medium</option>
                  <option value="Large">Large</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Value / Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="500"
                  required
                  value={parcelValue}
                  onChange={e => setParcelValue(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Description</label>
              <textarea
                placeholder="Describe parcel contents..."
                required
                rows="2"
                value={parcelDescription}
                onChange={e => setParcelDescription(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition resize-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Assign Fleet Driver</label>
            <select
              required
              value={assignedDriver}
              onChange={e => setAssignedDriver(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 transition"
            >
              <option value="">-- Select Driver --</option>
              {drivers.filter(d => d.isActive !== false).map(d => (
                <option key={d._id} value={d._id}>
                  {d.name} ({d.phone}) - [{d.status}]
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-semibold py-3 rounded-xl text-sm transition shadow-lg shadow-indigo-600/10 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <Truck className="h-4.5 w-4.5" />}
            Dispatch Delivery Order
          </button>
        </form>
      </div>
      
      {/* Map picker widget (7 columns) */}
      <div className="lg:col-span-7 bg-slate-900/60 border border-slate-800 rounded-3xl p-4 flex flex-col h-[650px] overflow-hidden">
        <div className="flex items-center gap-2 mb-3 px-2">
          <MapIcon className="h-5 w-5 text-indigo-400" />
          <h3 className="text-base font-bold font-outfit text-white">Click Map to Set Destination</h3>
        </div>
        <div ref={mapContainerRef} className="flex-1 w-full rounded-2xl border border-slate-850 overflow-hidden z-0"></div>
      </div>

    </div>
  );
}

// =========================================================
// 4. ALL SHIPMENTS VIEW COMPONENT
// =========================================================
function AllShipmentsView() {
  const { shipments } = useOutletContext();
  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm animate-fadeIn">
      <h3 className="text-base font-bold text-white mb-6 uppercase tracking-wider font-outfit">
        📦 Dispatch Log Book & Activity History
      </h3>
      {shipments.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-slate-800 rounded-3xl">
          <MapPinOff className="h-10 w-10 text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-450 italic">No packages have been dispatched yet.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase">
                <th className="pb-4">Tracking ID</th>
                <th className="pb-4">Recipient Name</th>
                <th className="pb-4">Destination Address</th>
                <th className="pb-4">Parcel Specs</th>
                <th className="pb-4">Assigned Driver</th>
                <th className="pb-4">Status</th>
                <th className="pb-4 text-right">Proof of Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850 text-xs">
              {shipments.map(s => (
                <tr key={s._id} className="hover:bg-slate-950/40 transition">
                  <td className="py-4 font-mono font-bold text-indigo-400">{s.trackingId}</td>
                  <td className="py-4 font-semibold text-slate-200">{s.recipientName}</td>
                  <td className="py-4 text-slate-400 max-w-xs truncate">{s.destinationAddress}</td>
                  <td className="py-4 text-slate-300">
                    {s.parcelType ? (
                      <div>
                        <span className="font-bold text-white">{s.parcelType}</span>
                        <span className="text-slate-450 block text-[10px]">
                          {s.parcelWeight} kg • {s.parcelSize} • ₹{s.parcelValue}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-655 text-[10px]">N/A</span>
                    )}
                  </td>
                  <td className="py-4 text-slate-350">{s.assignedDriver?.name || 'Unassigned'}</td>
                  <td className="py-4">
                    <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] uppercase font-bold border ${
                      s.status === 'delivered' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                      s.status === 'in-transit' ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' :
                      'bg-amber-500/10 text-amber-400 border-amber-500/20'
                    }`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    {s.deliveryProofUrl ? (
                      <a 
                        href={s.deliveryProofUrl} 
                        target="_blank" 
                        rel="noreferrer"
                        className="text-xs text-indigo-400 hover:text-indigo-300 font-bold underline"
                      >
                        View Photo Proof
                      </a>
                    ) : (
                      <span className="text-slate-650 italic">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// =========================================================
// 5. FLEET MAP VIEW COMPONENT
// =========================================================
function FleetMapView() {
  const { drivers, shipments } = useOutletContext();
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markers = useRef({});

  useEffect(() => {
    if (!mapRef.current) return;

    const delhiCenter = [28.6139, 77.2090];
    const map = window.L.map(mapRef.current).setView(delhiCenter, 11);
    mapInstance.current = map;

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    mapRef.current.classList.add('dark-map');

    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  // Update positions dynamically
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    // Clear previous layers
    Object.keys(markers.current).forEach(key => {
      map.removeLayer(markers.current[key]);
    });
    markers.current = {};

    // 1. Render Online Driver Coordinates
    drivers.forEach(d => {
      if (d.currentLocation && d.currentLocation.lat && d.currentLocation.lng) {
        const isOnline = d.status !== 'offline';
        const iconHtml = `
          <div class="relative flex items-center justify-center animate-fadeIn">
            <div class="h-8 w-8 rounded-full ${isOnline ? 'bg-indigo-650 border-2 border-slate-900 shadow-md shadow-indigo-600/50' : 'bg-slate-500 border-2 border-slate-900'} flex items-center justify-center text-white text-xs">
              🚚
            </div>
            <div class="absolute -top-1 -right-1 h-3 w-3 rounded-full ${isOnline ? 'bg-emerald-400 animate-ping' : 'bg-slate-400'} border-2 border-slate-900"></div>
          </div>
        `;
        const icon = window.L.divIcon({
          html: iconHtml,
          className: 'driver-live-ico',
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });

        const marker = window.L.marker([d.currentLocation.lat, d.currentLocation.lng], { icon })
          .bindPopup(`<b>Driver: ${d.name}</b><br/>Status: <span class="capitalize">${d.status}</span><br/>Phone: ${d.phone}`)
          .addTo(map);

        markers.current[`d-${d._id}`] = marker;
      }
    });

    // 2. Render Unfinished Shipment drop-off points
    shipments.forEach(s => {
      if (s.status !== 'delivered' && s.status !== 'failed') {
        const destIconHtml = `
          <div class="relative flex items-center justify-center">
            <div class="h-8 w-8 rounded-full bg-rose-600 border-2 border-slate-900 shadow-md shadow-rose-600/50 flex items-center justify-center text-white">
              📍
            </div>
          </div>
        `;
        const icon = window.L.divIcon({
          html: destIconHtml,
          className: 'shipment-live-ico',
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });

        const marker = window.L.marker([s.destinationCoords.lat, s.destinationCoords.lng], { icon })
          .bindPopup(`<b>Package: ${s.trackingId}</b><br/>To: ${s.recipientName}<br/>Address: ${s.destinationAddress}`)
          .addTo(map);

        markers.current[`s-${s._id}`] = marker;
      }
    });

  }, [drivers, shipments]);

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-6 backdrop-blur-sm flex flex-col h-[650px] animate-fadeIn">
      <div className="flex justify-between items-center mb-4 px-2">
        <div className="flex items-center gap-2">
          <MapIcon className="h-5 w-5 text-indigo-400" />
          <h2 className="text-base font-bold font-outfit text-white">Live Central Map Overlay</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
          <span className="h-2 w-2 rounded-full bg-indigo-400 animate-ping"></span> Real-time coordinates streaming
        </span>
      </div>
      <div ref={mapRef} className="flex-1 w-full rounded-2xl border border-slate-850 overflow-hidden z-0"></div>
    </div>
  );
}
