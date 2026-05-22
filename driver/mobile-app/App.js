import React, { useState, useEffect, useRef } from 'react';
import { 
  StyleSheet, 
  Text, 
  View, 
  TextInput, 
  TouchableOpacity, 
  ActivityIndicator, 
  ScrollView, 
  Image, 
  Alert, 
  Platform,
  SafeAreaView,
  StatusBar
} from 'react-native';
import { io } from 'socket.io-client';
import * as Location from 'expo-location';
import { Camera, CameraView } from 'expo-camera';

// Detect default server address: localhost for web/iOS simulator, 10.0.2.2 for Android emulator
const getDefaultServerUrl = () => {
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5000';
  }
  return 'http://localhost:5000';
};

export default function App() {
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [driver, setDriver] = useState(null);
  
  const [activeShipments, setActiveShipments] = useState([]);
  const [selectedShipment, setSelectedShipment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);

  // Camera & Photo State
  const [showCamera, setShowCamera] = useState(false);
  const [hasCameraPermission, setHasCameraPermission] = useState(null);
  const [photoUri, setPhotoUri] = useState(null);

  const socketRef = useRef(null);
  const locationWatcherRef = useRef(null);
  const cameraRef = useRef(null);

  // Request Permissions on mount
  useEffect(() => {
    (async () => {
      const { status: locStatus } = await Location.requestForegroundPermissionsAsync();
      const { status: camStatus } = await Camera.requestCameraPermissionsAsync();
      setHasCameraPermission(camStatus === 'granted');
    })();
  }, []);

  // Socket Connection Cleanup
  useEffect(() => {
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
      if (locationWatcherRef.current) locationWatcherRef.current.remove();
    };
  }, []);

  // Connect to Socket
  const connectSocket = (driverId) => {
    if (socketRef.current) socketRef.current.disconnect();
    
    socketRef.current = io(serverUrl);
    socketRef.current.on('connect', () => {
      console.log('Driver mobile app connected to socket:', socketRef.current.id);
    });
  };

  // Login handler
  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all credentials.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${serverUrl}/api/driver/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to authenticate driver');
      }

      setDriver(data);
      setIsAuthenticated(true);
      connectSocket(data._id);
      fetchShipments(data._id);
    } catch (error) {
      Alert.alert('Login Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Fetch assigned shipments
  const fetchShipments = async (driverId) => {
    try {
      const response = await fetch(`${serverUrl}/api/driver/shipments/${driverId}`);
      const data = await response.json();
      if (response.ok) {
        setActiveShipments(data);
        if (data.length > 0) {
          setSelectedShipment(data[0]);
        } else {
          setSelectedShipment(null);
        }
      }
    } catch (error) {
      console.error('Error fetching shipments:', error);
    }
  };

  // Start active delivery tracking (Streams live GPS to backend)
  const startTrip = async () => {
    if (!selectedShipment) return;

    let { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'GPS location access is required to track deliveries.');
      return;
    }

    // Set status to in-transit in backend
    try {
      await fetch(`${serverUrl}/api/driver/shipments/${selectedShipment._id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in-transit', description: 'Driver is en-route to destination.' })
      });
      fetchShipments(driver._id);
    } catch (err) {
      console.error('Failed to update trip status:', err);
    }

    setTracking(true);

    // Stream GPS positions
    locationWatcherRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 3000, // Update location every 3 seconds
        distanceInterval: 5  // Update if driver moves 5 meters
      },
      (location) => {
        const { latitude, longitude } = location.coords;
        setCurrentLocation({ latitude, longitude });

        // Emit location via Socket
        if (socketRef.current) {
          socketRef.current.emit('driver-location-update', {
            driverId: driver._id,
            shipmentId: selectedShipment._id,
            lat: latitude,
            lng: longitude
          });
        }
      }
    );
  };

  // Stop active tracking
  const stopTrip = async () => {
    setTracking(false);
    if (locationWatcherRef.current) {
      await locationWatcherRef.current.remove();
      locationWatcherRef.current = null;
    }
  };

  // Launch Camera or Web mock to take delivery proof picture
  const takeProofPhoto = async () => {
    if (!hasCameraPermission) {
      Alert.alert('No Camera Access', 'Please allow camera access in permissions settings.');
      // Web mock fallback
      if (Platform.OS === 'web') {
        setPhotoUri('https://images.unsplash.com/photo-1534536281715-e28d76689b4d?q=80&w=400');
        setShowCamera(false);
      }
      return;
    }
    setShowCamera(true);
  };

  const capturePhoto = async () => {
    if (cameraRef.current) {
      try {
        const options = { quality: 0.5, base64: true };
        const data = await cameraRef.current.takePictureAsync(options);
        setPhotoUri(data.uri);
        setShowCamera(false);
      } catch (err) {
        console.error('Camera capture error:', err);
        // Fallback photo
        setPhotoUri('https://images.unsplash.com/photo-1534536281715-e28d76689b4d?q=80&w=400');
        setShowCamera(false);
      }
    } else {
      // Fallback photo if ref is missing
      setPhotoUri('https://images.unsplash.com/photo-1534536281715-e28d76689b4d?q=80&w=400');
      setShowCamera(false);
    }
  };

  // Submit delivery proof to backend
  const completeDelivery = async () => {
    if (!selectedShipment || !photoUri) return;

    setLoading(true);
    try {
      const response = await fetch(`${serverUrl}/api/driver/shipments/${selectedShipment._id}/deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proofImage: photoUri
        })
      });
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to complete delivery');
      }

      Alert.alert('Success', 'Package delivered and photo proof logged successfully!');
      
      // Stop tracking
      await stopTrip();
      
      setPhotoUri(null);
      fetchShipments(driver._id);
    } catch (error) {
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Render Camera Screen
  if (showCamera) {
    return (
      <View style={styles.cameraContainer}>
        {Platform.OS === 'web' ? (
          <View style={styles.cameraWebFallback}>
            <Text style={styles.webFallbackText}>[Camera View Simulator]</Text>
            <TouchableOpacity style={styles.captureButton} onPress={() => {
              setPhotoUri('https://images.unsplash.com/photo-1534536281715-e28d76689b4d?q=80&w=400');
              setShowCamera(false);
            }}>
              <Text style={styles.captureButtonText}>Simulate Capture</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <CameraView style={styles.camera} ref={cameraRef}>
            <View style={styles.cameraOverlay}>
              <TouchableOpacity style={styles.captureButton} onPress={capturePhoto}>
                <View style={styles.innerCaptureButton} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelCameraButton} onPress={() => setShowCamera(false)}>
                <Text style={styles.cancelCameraText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </CameraView>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#090d16" />
      
      {!isAuthenticated ? (
        /* LOGIN PANEL */
        <ScrollView contentContainerStyle={styles.scrollContainer}>
          <View style={styles.loginCard}>
            <View style={styles.iconContainer}>
              <Text style={styles.logoIcon}>🚚</Text>
            </View>
            <Text style={styles.title}>ShipTrack Driver</Text>
            <Text style={styles.subtitle}>Enter mobile app credentials to sync dispatches</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Server URL</Text>
              <TextInput
                value={serverUrl}
                onChangeText={setServerUrl}
                placeholder="http://localhost:5000"
                placeholderTextColor="#475569"
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="driver@shiptrack.com"
                placeholderTextColor="#475569"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor="#475569"
                secureTextEntry
                style={styles.input}
              />
            </View>

            <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
              {loading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buttonText}>Log In to Fleet</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        /* DRIVER PORTAL */
        <ScrollView contentContainerStyle={styles.driverScroll}>
          {/* Header Profile */}
          <View style={styles.profileBar}>
            <View>
              <Text style={styles.driverName}>{driver?.name}</Text>
              <Text style={styles.driverPhone}>{driver?.phone}</Text>
            </View>
            <View style={styles.onlineBadge}>
              <View style={styles.pulseDot} />
              <Text style={styles.onlineText}>Active</Text>
            </View>
          </View>

          {/* Active Job Assignment */}
          {!selectedShipment ? (
            <View style={styles.noJobCard}>
              <Text style={styles.noJobEmoji}>📭</Text>
              <Text style={styles.noJobText}>No Shipments Assigned</Text>
              <Text style={styles.noJobSub}>Check back later or contact your dispatcher.</Text>
              <TouchableOpacity style={styles.refreshButton} onPress={() => fetchShipments(driver._id)}>
                <Text style={styles.refreshText}>Refresh Jobs List</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.jobCard}>
              <View style={styles.jobHeader}>
                <Text style={styles.jobBadge}>Assigned Package</Text>
                <Text style={styles.trackingId}>{selectedShipment.trackingId}</Text>
              </View>

              <View style={styles.jobDetails}>
                <Text style={styles.detailTitle}>Customer</Text>
                <Text style={styles.detailValue}>{selectedShipment.recipientName}</Text>
                <Text style={styles.detailSub}>{selectedShipment.recipientPhone}</Text>

                <Text style={[styles.detailTitle, { marginTop: 12 }]}>Delivery Destination</Text>
                <Text style={styles.detailValue}>{selectedShipment.destinationAddress}</Text>
              </View>

              {selectedShipment.parcelType && (
                <View style={[styles.coordsCard, { marginBottom: 16, backgroundColor: '#0f172a', borderColor: '#334155' }]}>
                  <Text style={[styles.detailTitle, { color: '#6366f1' }]}>📦 Parcel Details</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                    <View>
                      <Text style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Type</Text>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#ffffff', marginTop: 2 }}>{selectedShipment.parcelType}</Text>
                    </View>
                    <View>
                      <Text style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Weight</Text>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#ffffff', marginTop: 2 }}>{selectedShipment.parcelWeight} kg</Text>
                    </View>
                    <View>
                      <Text style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Size</Text>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#ffffff', marginTop: 2 }}>{selectedShipment.parcelSize}</Text>
                    </View>
                  </View>
                  <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: '#1e293b', paddingTop: 8 }}>
                    <Text style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>Description</Text>
                    <Text style={{ fontSize: 12, color: '#cbd5e1', fontStyle: 'italic', marginTop: 2 }}>"{selectedShipment.parcelDescription}"</Text>
                  </View>
                </View>
              )}

              {/* Simulated/Real GPS Coordinates output */}
              <View style={styles.coordsCard}>
                <Text style={styles.coordsTitle}>GPS Operations Stream</Text>
                <Text style={styles.coordsValue}>
                  {currentLocation 
                    ? `Lat: ${currentLocation.latitude.toFixed(6)}\nLng: ${currentLocation.longitude.toFixed(6)}`
                    : 'System GPS Offline'
                  }
                </Text>
              </View>

              {/* Trip Controls */}
              <View style={styles.tripActions}>
                {!tracking ? (
                  <TouchableOpacity style={styles.startTripButton} onPress={startTrip}>
                    <Text style={styles.tripButtonText}>▶ Start GPS Delivery Stream</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.stopTripButton} onPress={stopTrip}>
                    <Text style={styles.tripButtonText}>⏸ Pause GPS Stream</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Proof of delivery controls */}
              <View style={styles.proofSection}>
                <Text style={styles.proofHeading}>Delivery Proof & Receipt</Text>
                
                {photoUri ? (
                  <View style={styles.photoContainer}>
                    <Image source={{ uri: photoUri }} style={styles.proofPreview} />
                    <TouchableOpacity style={styles.changePhotoButton} onPress={takeProofPhoto}>
                      <Text style={styles.changePhotoText}>Retake Photo</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity 
                    style={[styles.cameraLauncher, { opacity: tracking ? 1 : 0.6 }]} 
                    disabled={!tracking} 
                    onPress={takeProofPhoto}
                  >
                    <Text style={styles.cameraLauncherEmoji}>📷</Text>
                    <Text style={styles.cameraLauncherText}>Take Drop-off Photo Proof</Text>
                    <Text style={styles.cameraLauncherSub}>Must start GPS trip before completing</Text>
                  </TouchableOpacity>
                )}

                {photoUri && (
                  <TouchableOpacity 
                    style={styles.submitDeliveryButton} 
                    onPress={completeDelivery}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.tripButtonText}>Complete & Submit Package</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          <TouchableOpacity style={styles.logoutButton} onPress={() => setIsAuthenticated(false)}>
            <Text style={styles.logoutText}>Sign Out from Device</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  loginCard: {
    backgroundColor: '#0f172a',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: '#1e293b',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  iconContainer: {
    alignSelf: 'center',
    backgroundColor: '#6366f1',
    padding: 12,
    borderRadius: 16,
    marginBottom: 16,
  },
  logoIcon: {
    fontSize: 28,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: '#94a3b8',
    textAlign: 'center',
    marginBottom: 24,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#1e293b',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#ffffff',
    fontSize: 14,
  },
  button: {
    backgroundColor: '#6366f1',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  driverScroll: {
    padding: 20,
  },
  profileBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 20,
  },
  driverName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  driverPhone: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  pulseDot: {
    height: 6,
    width: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    marginRight: 6,
  },
  onlineText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#10b981',
    textTransform: 'uppercase',
  },
  noJobCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 20,
  },
  noJobEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  noJobText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 4,
  },
  noJobSub: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 20,
  },
  refreshButton: {
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  refreshText: {
    color: '#6366f1',
    fontWeight: 'bold',
    fontSize: 12,
  },
  jobCard: {
    backgroundColor: '#0f172a',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 20,
  },
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    paddingBottom: 12,
    marginBottom: 16,
  },
  jobBadge: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#6366f1',
    textTransform: 'uppercase',
  },
  trackingId: {
    fontSize: 14,
    fontWeight: 'bold',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#ffffff',
  },
  jobDetails: {
    marginBottom: 20,
  },
  detailTitle: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#64748b',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  detailSub: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
  coordsCard: {
    backgroundColor: '#020617',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 16,
  },
  coordsTitle: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#64748b',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  coordsValue: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#94a3b8',
    lineHeight: 18,
  },
  tripActions: {
    marginBottom: 20,
  },
  startTripButton: {
    backgroundColor: '#10b981',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  stopTripButton: {
    backgroundColor: '#f59e0b',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tripButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  proofSection: {
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
    paddingTop: 16,
  },
  proofHeading: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 12,
  },
  cameraLauncher: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#334155',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  cameraLauncherEmoji: {
    fontSize: 24,
    marginBottom: 6,
  },
  cameraLauncherText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#94a3b8',
  },
  cameraLauncherSub: {
    fontSize: 10,
    color: '#475569',
    marginTop: 2,
  },
  photoContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  proofPreview: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    backgroundColor: '#020617',
  },
  changePhotoButton: {
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#1e293b',
    borderRadius: 8,
  },
  changePhotoText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: 'bold',
  },
  submitDeliveryButton: {
    backgroundColor: '#6366f1',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutButton: {
    marginTop: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: {
    color: '#f87171',
    fontSize: 12,
    fontWeight: 'bold',
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  camera: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  cameraOverlay: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingVertical: 24,
  },
  captureButton: {
    height: 72,
    width: 72,
    borderRadius: 36,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  innerCaptureButton: {
    height: 60,
    width: 60,
    borderRadius: 30,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#000000',
  },
  cancelCameraButton: {
    padding: 12,
  },
  cancelCameraText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  cameraWebFallback: {
    flex: 1,
    backgroundColor: '#0f172a',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  webFallbackText: {
    color: '#94a3b8',
    fontSize: 16,
    marginBottom: 24,
  },
  captureButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14,
  }
});
