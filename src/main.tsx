import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowLeft,
  Atom,
  BookOpen,
  Eye,
  Gauge,
  Info,
  Maximize2,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  ZoomIn,
} from "lucide-react";
import "./styles.css";
import { BodyId, CelestialData, moonData, PlanetData, PlanetId, planets, sunData } from "./solarData";
import { SolarSystemScene, SceneMode } from "./solarSystemScene";

function bodyIdFromHash(): BodyId | null {
  const id = window.location.hash.replace("#", "") as BodyId;
  return id === "sun" || id === "moon" || id === "earth-system" || planets.some((planet) => planet.id === id) ? id : null;
}

function formatRotation(hours: number) {
  const direction = hours < 0 ? "逆向自转" : "顺向自转";
  const abs = Math.abs(hours);
  return `${abs >= 48 ? `${(abs / 24).toFixed(1)} 天` : `${abs.toFixed(1)} 小时`} · ${direction}`;
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PlanetButton({
  planet,
  selected,
  onSelect,
}: {
  planet: PlanetData;
  selected: boolean;
  onSelect: (id: PlanetId) => void;
}) {
  return (
    <button className={`planet-button ${selected ? "active" : ""}`} onClick={() => onSelect(planet.id)}>
      <span className="planet-dot" style={{ background: `linear-gradient(135deg, ${planet.colorA}, ${planet.colorB})` }} />
      <span>{planet.name}</span>
    </button>
  );
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<SolarSystemScene | null>(null);
  const [selectedId, setSelectedId] = useState<BodyId | null>(() => bodyIdFromHash());
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showHabitableZone, setShowHabitableZone] = useState(true);
  const [timeScale, setTimeScale] = useState(1);

  const selectedPlanet = useMemo<CelestialData | null>(
    () => (selectedId === "sun" ? sunData : selectedId === "moon" ? moonData : planets.find((planet) => planet.id === selectedId) ?? null),
    [selectedId],
  );
  const isEarthSystem = selectedId === "earth-system";

  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }

    const scene = new SolarSystemScene(canvasRef.current, {
      onPlanetSelect: (id) => setSelectedId(id),
      onPlanetHover: (body) => setHoveredName(body?.name ?? null),
    });
    sceneRef.current = scene;
    scene.setTimeScale(timeScale);
    scene.setPlaying(isPlaying);
    scene.setLabelsVisible(showLabels);
    scene.setHabitableZoneVisible(showHabitableZone);
    scene.start();

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setSelectedPlanet(selectedId);
    if (selectedId) {
      window.history.replaceState(null, "", `#${selectedId}`);
    } else if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [selectedId]);

  useEffect(() => {
    const handleHashChange = () => setSelectedId(bodyIdFromHash());
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    sceneRef.current?.setTimeScale(timeScale);
  }, [timeScale]);

  useEffect(() => {
    sceneRef.current?.setPlaying(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    sceneRef.current?.setLabelsVisible(showLabels);
  }, [showLabels]);

  useEffect(() => {
    sceneRef.current?.setHabitableZoneVisible(showHabitableZone);
  }, [showHabitableZone]);

  const handleBack = () => {
    setSelectedId(selectedId === "earth" || selectedId === "moon" ? "earth-system" : null);
  };

  const mode: SceneMode = selectedPlanet || isEarthSystem ? "detail" : "overview";

  return (
    <main className="app-shell">
      <canvas ref={canvasRef} className="space-canvas" aria-label="太阳系 3D 演示画布" />

      <section className="topbar">
        <div>
          <p className="eyebrow">Three.js 交互式天文课堂</p>
          <h1>{isEarthSystem ? "地月系统 · Earth-Moon System" : selectedPlanet ? `${selectedPlanet.name} · ${selectedPlanet.englishName}` : "太阳系 3D 教学演示"}</h1>
        </div>
        <div className="top-actions">
          {selectedPlanet || isEarthSystem ? (
            <button className="icon-button wide" onClick={handleBack} title={selectedId === "earth" || selectedId === "moon" ? "返回地月系统" : "返回太阳系总览"}>
              <ArrowLeft size={18} />
              <span>{selectedId === "earth" || selectedId === "moon" ? "地月系统" : "总览"}</span>
            </button>
          ) : (
            <span className="hover-chip">
              <Eye size={16} />
              {hoveredName ? `正在指向：${hoveredName}` : "点击星球进入详情"}
            </span>
          )}
        </div>
      </section>

      <aside className={`side-panel ${mode}`}>
        {isEarthSystem ? (
          <>
            <div className="panel-heading">
              <Orbit size={30} />
              <div>
                <p className="eyebrow">两级观察模式</p>
                <h2>地月系统</h2>
              </div>
            </div>
            <p className="lesson-text">
              月球按近似真实椭圆轨道绕地球运行。点击地球进入地球高清模型；点击月球进入月球高清模型。
            </p>
            <div className="stat-grid">
              <Stat label="平均月地距离" value="384,400 km" />
              <Stat label="近地点" value="约 363,300 km" />
              <Stat label="远地点" value="约 405,500 km" />
              <Stat label="轨道偏心率" value="0.0549" />
              <Stat label="公转周期" value="27.32 天" />
              <Stat label="潮汐锁定" value="自转约等于公转" />
            </div>
            <div className="teaching-card">
              <BookOpen size={18} />
              <div>
                <strong>课堂观察</strong>
                <p>椭圆轨道会让月球与地球的距离持续变化，这也是超级月亮等现象的基础。</p>
              </div>
            </div>
          </>
        ) : selectedPlanet ? (
          <>
            <div className="panel-heading">
              <span className="planet-dot large" style={{ background: `linear-gradient(135deg, ${selectedPlanet.colorA}, ${selectedPlanet.colorB})` }} />
              <div>
                <p className="eyebrow">{selectedPlanet.type}</p>
                <h2>{selectedPlanet.name}</h2>
              </div>
            </div>
            <p className="lesson-text">{selectedPlanet.lesson}</p>
            <div className="stat-grid">
              <Stat label="质量" value={selectedPlanet.massKg} />
              <Stat label="直径" value={`${selectedPlanet.diameterKm.toLocaleString()} km`} />
              <Stat label="密度" value={selectedPlanet.density} />
              <Stat label={selectedPlanet.id === "moon" ? "距地平均距离" : "距日平均距离"} value={selectedPlanet.id === "moon" ? selectedPlanet.distanceKm : `${selectedPlanet.distanceAu} AU · ${selectedPlanet.distanceKm}`} />
              <Stat label="公转周期" value={`${selectedPlanet.orbitalPeriodDays.toLocaleString()} 天`} />
              <Stat label="自转周期" value={formatRotation(selectedPlanet.rotationPeriodHours)} />
              <Stat label="表面重力" value={selectedPlanet.gravity} />
              <Stat label="卫星数量" value={`${selectedPlanet.moons} 个`} />
              <Stat label="地轴倾角" value={selectedPlanet.axialTilt} />
              <Stat label="平均温度" value={selectedPlanet.averageTemp} />
            </div>
            <div className="teaching-card">
              <Sparkles size={18} />
              <div>
                <strong>观察重点</strong>
                <p>{selectedPlanet.feature}</p>
              </div>
            </div>
            <div className="teaching-card">
              <Atom size={18} />
              <div>
                <strong>大气组成</strong>
                <p>{selectedPlanet.atmosphere}</p>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="panel-heading">
              <Orbit size={30} />
              <div>
                <p className="eyebrow">总览模式</p>
                <h2>真实轨道比例</h2>
              </div>
            </div>
            <p className="lesson-text">
              行星轨道半径按真实日均距离 AU 等比例绘制；太阳和行星大小为可见性增强比例，避免真实比例下行星无法观察。
            </p>
            <div className="control-row">
              <button className="icon-button" onClick={() => setIsPlaying((value) => !value)} title={isPlaying ? "暂停公转" : "播放公转"}>
                {isPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
              <label className="range-control">
                <span>时间倍率</span>
                <input
                  type="range"
                  min="0"
                  max="60"
                  value={timeScale}
                  onChange={(event) => setTimeScale(Number(event.target.value))}
                />
                <strong>{timeScale}×</strong>
              </label>
            </div>
            <div className="toggle-grid">
              <label>
                <input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
                星球标签
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={showHabitableZone}
                  onChange={(event) => setShowHabitableZone(event.target.checked)}
                />
                宜居带
              </label>
            </div>
            <div className="planet-list">
              <button className={`planet-button ${selectedId === "sun" ? "active" : ""}`} onClick={() => setSelectedId("sun")}>
                <span className="planet-dot" style={{ background: `linear-gradient(135deg, ${sunData.colorA}, ${sunData.colorB})` }} />
                <span>{sunData.name}</span>
              </button>
              {planets.map((planet) => (
                <PlanetButton key={planet.id} planet={planet} selected={(planet.id === "earth" && String(selectedId) === "earth-system") || planet.id === selectedId} onSelect={(id) => setSelectedId(id === "earth" ? "earth-system" : id)} />
              ))}
            </div>
            <div className="teaching-card compact">
              <BookOpen size={18} />
              <div>
                <strong>课堂问题</strong>
                <p>为什么内行星间距很近，而木星之后的轨道空旷得多？缩放到外层行星再观察一次。</p>
              </div>
            </div>
          </>
        )}
      </aside>

      <section className="bottom-dock">
        <div className="dock-item">
          <ZoomIn size={17} />
          <span>滚轮缩放</span>
        </div>
        <div className="dock-item">
          <RotateCcw size={17} />
          <span>{selectedPlanet || isEarthSystem ? "拖拽旋转模型" : "左键拖拽移动视角"}</span>
        </div>
        <div className="dock-item">
          <Maximize2 size={17} />
          <span>{selectedPlanet || isEarthSystem ? "点击天体继续放大" : "Ctrl + 左键旋转"}</span>
        </div>
        <div className="dock-item">
          <Gauge size={17} />
          <span>轨道：真实 AU 比例</span>
        </div>
      </section>

      <section className="scale-strip" aria-label="轨道比例尺">
        <Info size={16} />
        <span>1 AU = 地球到太阳的平均距离。外侧行星距离差异巨大，所以总览视角保留缩放和拖拽控制。</span>
      </section>

      <div id="planet-label-layer" className={showLabels ? "label-layer visible" : "label-layer"} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
