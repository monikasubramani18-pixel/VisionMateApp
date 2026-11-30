import { useState, useRef, useEffect } from "react";
import { StyleSheet, Text, View, TouchableOpacity, Vibration } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Speech from "expo-speech";

// ---------- SETTINGS ----------
// Laptop IP: terminal la `ipconfig` run panni IPv4 Address paarunga
const SERVER_URL = "http://10.140.44.238:8000";
const COOLDOWN_MS = 4000;     // same message 4 sec ku once mattum
const SCAN_EVERY_MS = 1500;   // 1.5 sec ku oru frame

// ---------- TAMIL / ENGLISH TEXT ----------
const TAMIL = {
  person: "மனிதர்", chair: "நாற்காலி", bottle: "பாட்டில்",
  "cell phone": "கைபேசி", laptop: "மடிக்கணினி", book: "புத்தகம்",
  cup: "கோப்பை", tv: "தொலைக்காட்சி", bed: "படுக்கை",
  couch: "சோபா", "dining table": "மேசை", backpack: "முதுகுப்பை",
  clock: "கடிகாரம்", keyboard: "விசைப்பலகை", mouse: "மவுஸ்",
};
const POS_EN = { left: "on your left", center: "in front of you", right: "on your right" };
const POS_TA = { left: "உங்கள் இடப்பக்கம்", center: "உங்களுக்கு முன்னால்", right: "உங்கள் வலப்பக்கம்" };

function buildMessage(obj, lang) {
  if (lang === "ta-IN") {
    const text = `${TAMIL[obj.label] || obj.label} ${POS_TA[obj.position]}`;
    return obj.close ? `எச்சரிக்கை! மிக அருகில் ${text}` : text;
  }
  return obj.close
    ? `Warning! ${obj.label} very close, ${POS_EN[obj.position]}`
    : `${obj.label} ${POS_EN[obj.position]}`;
}

function buildSummary(objs, lang) {
  if (!objs.length) {
    return lang === "ta-IN" ? "தெளிவான பொருட்கள் எதுவும் தெரியவில்லை" : "I cannot see any clear objects";
  }
  const top = objs.slice(0, 3);
  if (lang === "ta-IN") {
    return "நான் பார்ப்பது: " + top.map((o) => `${TAMIL[o.label] || o.label} ${POS_TA[o.position]}`).join(", ");
  }
  return "I can see " + top.map((o) => `${o.label} ${POS_EN[o.position]}`).join(", ");
}

export default function App() {
  const [permission, requestPermission] = useCameraPermissions();
  const [lang, setLang] = useState("en-IN");
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("Press Start Scanning");

  const cameraRef = useRef(null);
  const busy = useRef(false);
  const lastSpoken = useRef({});
  const lastObjects = useRef([]);

  const scan = async () => {
    if (busy.current || !cameraRef.current) return;
    busy.current = true;
    try {
            const photo = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        base64: true,
        skipProcessing: true,
      });

      const res = await fetch(`${SERVER_URL}/detect64`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: photo.base64 }),
      });
      const data = await res.json();
      const objs = data.objects || [];
      lastObjects.current = objs;

      if (!objs.length) {
        setStatus("No clear objects");
        return;
      }

      const top = objs[0];   // nearest (biggest) object
      setStatus(buildMessage(top, "en-IN"));

      if (top.close) Vibration.vibrate(300);

      const msg = buildMessage(top, lang);
      const now = Date.now();
      const speaking = await Speech.isSpeakingAsync();
      if (!speaking && now - (lastSpoken.current[msg] || 0) > COOLDOWN_MS) {
        Speech.speak(msg, { language: lang });
        lastSpoken.current[msg] = now;
      }
    } catch (e) {
      setStatus("Error: " + e.message);
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    if (!running) return;
    const id = setInterval(scan, SCAN_EVERY_MS);
    return () => clearInterval(id);
  }, [running, lang]);

  const speakSummary = () => {
    Speech.stop();
    Speech.speak(buildSummary(lastObjects.current, lang), { language: lang });
  };

  if (!permission) return <View />;

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Camera permission venum</Text>
        <TouchableOpacity style={styles.btn} onPress={requestPermission} accessibilityLabel="Allow camera">
          <Text style={styles.btnText}>Allow Camera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={styles.camera} facing="back" animateShutter={false} />

      <View style={styles.controls}>
        <Text style={styles.status}>{status}</Text>
        <Text style={styles.text}>Voice: {lang === "ta-IN" ? "Tamil" : "English"}</Text>

        <TouchableOpacity
          style={[styles.btn, running && styles.btnStop]}
          onPress={() => { Speech.stop(); setRunning(!running); }}
          accessibilityLabel={running ? "Stop scanning" : "Start scanning"}
        >
          <Text style={styles.btnText}>{running ? "Stop Scanning" : "Start Scanning"}</Text>
        </TouchableOpacity>

        <View style={styles.row}>
          <TouchableOpacity style={[styles.btn, styles.btnAlt, styles.half]} onPress={speakSummary} accessibilityLabel="What is around me">
            <Text style={styles.btnText}>Summary</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnAlt, styles.half]}
            onPress={() => setLang(lang === "en-IN" ? "ta-IN" : "en-IN")}
            accessibilityLabel="Switch language between English and Tamil"
          >
            <Text style={styles.btnText}>Language</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  controls: { padding: 16, backgroundColor: "#111", gap: 12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: "#000" },
  text: { color: "#fff", fontSize: 16, textAlign: "center" },
  status: { color: "#facc15", fontSize: 20, fontWeight: "bold", textAlign: "center" },
  row: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  btn: { backgroundColor: "#f97316", padding: 20, borderRadius: 14, alignItems: "center" },
  btnAlt: { backgroundColor: "#374151" },
  btnStop: { backgroundColor: "#dc2626" },
  btnText: { color: "#fff", fontSize: 20, fontWeight: "bold" },
});