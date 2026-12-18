import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Minus, Plus, Images, Compass, Target } from 'lucide-react';
import { soundFX } from '../utils/audio';
import { NotionIcon, GithubIcon, LinkedinIcon, YoutubeIcon, FacebookIcon, InstagramIcon, TwitterIcon } from './Icons';
import confetti from 'canvas-confetti';
import { useRoleTab } from '../context/RoleContext';
import { useGyroscopeTracking } from '../hooks/useGyroscopeTracking';
import { useDraggableCharacter } from '../hooks/useDraggableCharacter';
import { formatVintageTimestamp } from '../utils/polaroidExport';
import { useLabCursor, useLabHero, POSE_INDEX_MAP, ZOOM_FOCUS_MAP } from '../context/LabContext';
import { useSimpleMode } from '../context/SimpleModeContext';
import { useAnnounce } from '../context/AnnouncerContext';
import { useLanguage } from '../context/LanguageContext';
import { getSavedCursorPosition, saveCursorPosition } from '../utils/cursorPersistence';

/**
 * Full-Screen Reel-Accurate Character Hero Section
 * 
 * Features:
 * - 100vh / min-h-screen full viewport immersion (zero boxed 16:9 card)
 * - Seamless edge-to-edge character stage centered in viewport
 * - Continuous 2.5D head & gaze tracking with 60-120 FPS requestAnimationFrame loop
 * - Zero React re-renders on pointer movement
 * - Smooth cubic Hermite pose crossfading between Center, Left, and Right angles
 * - Clean Reel-matching typography & social icons in Bottom-Left
 * - Sleek dark pill "Shoot a look 📸" button in Bottom-Right
 */
const BASE_URL = import.meta.env.BASE_URL || './';
const BASELINE_SCALE = 0.95;
const IMG_BG_HERO = `${BASE_URL}assets/hero_poses/BgHero.jpg`;
const IMG_REAR = `${BASE_URL}assets/hero_poses/00-rear-view.png`;
const IMG_CENTER_UP = `${BASE_URL}assets/hero_poses/01-center-up.png`;
const IMG_LOWER_CENTER = `${BASE_URL}assets/hero_poses/02-lower-center.png`;
const IMG_CENTER_LEFT = `${BASE_URL}assets/hero_poses/03-center-left.png`;
const IMG_CENTER_RIGHT = `${BASE_URL}assets/hero_poses/04-center-right.png`;
const IMG_CENTER_FRONT = `${BASE_URL}assets/hero_poses/05-center-front.png`;
const IMG_UPPER_LEFT = `${BASE_URL}assets/hero_poses/06-upper-left.png`;
const IMG_LOWER_LEFT = `${BASE_URL}assets/hero_poses/07-lower-left.png`;
const IMG_UPPER_RIGHT = `${BASE_URL}assets/hero_poses/08-upper-right.png`;
const IMG_LOWER_RIGHT = `${BASE_URL}assets/hero_poses/09-lower-right.png`;

// Directional pose aliases
const IMG_IDLE = IMG_REAR;
const IMG_CENTER = IMG_CENTER_FRONT;
const IMG_UPPER_CENTER = IMG_CENTER_UP;
const IMG_LEFT = IMG_CENTER_LEFT;
const IMG_RIGHT = IMG_CENTER_RIGHT;

function HeroSection({
  heroRef,
  isInsideHero,
  setIsInsideHero,
  isInsideHeroRef: propIsInsideHeroRef,
  onPhotoCaptured,
  forcedState,
  reducedMotion
}) {
  const fallbackInsideHeroRef = useRef(false);
  const isInsideHeroRef = propIsInsideHeroRef || (isInsideHero && typeof isInsideHero === 'object' && 'current' in isInsideHero ? isInsideHero : fallbackInsideHeroRef);

  useEffect(() => {
    if (isInsideHeroRef === fallbackInsideHeroRef && typeof isInsideHero === 'boolean') {
      fallbackInsideHeroRef.current = isInsideHero;
    }
  }, [isInsideHero, isInsideHeroRef]);

  const { isSimpleMode } = useSimpleMode();
  const { announce } = useAnnounce();
  let languageContext = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    languageContext = useLanguage();
  } catch {
    // fallback
  }
  const t = languageContext?.t ?? ((key, fallback) => fallback || key);
  const isHindi = languageContext?.isHindi ?? false;
  const { activeRole, activeTrack } = useRoleTab();
  const { customCursorEnabled = true } = useLabCursor() || {};
  const {
    gazeMode = 'auto',
    poseOverride = null,
    characterZoom = 1.0,
    zoomFocus = 'center',
    flashConfettiEnabled = true,
    dragEnabled = true,
    dragBoundaryConstrained = true,
    dragAutoSnapBack = false,
    parallaxTiltEnabled = true,
    setCharacterZoom
  } = useLabHero() || {};

  const [isFlashing, setIsFlashing] = useState(false);
  const [photosCount, setPhotosCount] = useState(0);

  // Smooth fade transition state when activeRole changes
  const [roleFade, setRoleFade] = useState(true);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setRoleFade(false);
    const timer = setTimeout(() => {
      setRoleFade(true);
    }, 50);
    return () => clearTimeout(timer);
  }, [activeRole]);

  // Character Scaling System (Baseline 0.95 normalized to 100% / 1.0x, range 0.5 - 2.0)
  const [userScale, setUserScale] = useState(characterZoom || 1.0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showHudBadge, setShowHudBadge] = useState(false);
  const [hudMessage, setHudMessage] = useState(null);
  const hudTimerRef = useRef(null);
  const userScaleRef = useRef(userScale);
  const characterInnerRef = useRef(null);

  // Real-time mutable refs to prevent rAF closure stalling
  const poseOverrideRef = useRef(poseOverride);
  const gazeModeRef = useRef(gazeMode);
  const characterZoomRef = useRef(characterZoom);
  const flashConfettiEnabledRef = useRef(flashConfettiEnabled);
  const parallaxTiltEnabledRef = useRef(parallaxTiltEnabled);

  // oxlint-disable-next-line react/refs
  poseOverrideRef.current = poseOverride;
  // oxlint-disable-next-line react/refs
  gazeModeRef.current = gazeMode;
  // oxlint-disable-next-line react/refs
  characterZoomRef.current = characterZoom;
  // oxlint-disable-next-line react/refs
  flashConfettiEnabledRef.current = flashConfettiEnabled;
  // oxlint-disable-next-line react/refs
  parallaxTiltEnabledRef.current = parallaxTiltEnabled;

  const activeTransformOrigin = (ZOOM_FOCUS_MAP && ZOOM_FOCUS_MAP[zoomFocus]) || '50% 50%';

  // Sync characterZoom from LabContext
  useEffect(() => {
    if (typeof characterZoom === 'number') {
      // oxlint-disable-next-line react/set-state-in-effect
      setUserScale(characterZoom);
    }
  }, [characterZoom]);

  // Voice narration for character pose overrides
  const lastAnnouncedPoseRef = useRef(null);
  useEffect(() => {
    if (poseOverride !== null && poseOverride !== undefined) {
      const poseName = typeof poseOverride === 'number' ? (POSE_INDEX_MAP[poseOverride] || `Pose ${poseOverride}`) : poseOverride;
      if (lastAnnouncedPoseRef.current !== poseName) {
        lastAnnouncedPoseRef.current = poseName;
        if (announce) {
          announce(`Character pose changed to ${poseName}`, 'polite');
        }
      }
    }
  }, [poseOverride, announce]);

  // High-performance Mobile & Gyroscope tracking hook (Disabled in Simple Mode)
  const gyro = useGyroscopeTracking({
    enabled: !reducedMotion && !isSimpleMode,
    scrollEnabled: !isSimpleMode,
    reducedMotion: reducedMotion || isSimpleMode
  });

  // Keep isInsideHero in sync with simple mode
  useEffect(() => {
    if (isSimpleMode) {
      if (isInsideHeroRef) isInsideHeroRef.current = false;
      if (typeof setIsInsideHero === 'function') {
        setIsInsideHero(false);
      }
    }
  }, [isSimpleMode, isInsideHeroRef, setIsInsideHero]);

  useEffect(() => {
    userScaleRef.current = userScale;
  }, [userScale]);

  const effectiveScale = BASELINE_SCALE * userScale;

  // Direct DOM references for 120 FPS zero-render GPU updates (10 Total: 9 Directions + 1 Idle)
  const sectionRef = useRef(null);
  // Section bounding rect cache to eliminate forced synchronous reflow (layout thrashing) on pointermove
  const sectionRectRef = useRef(null);

  const updateSectionRect = useCallback(() => {
    if (sectionRef.current) {
      sectionRectRef.current = sectionRef.current.getBoundingClientRect();
    }
  }, []);
  const stageRef = useRef(null);
  const bgBackdropRef = useRef(null);
  const imgIdleRef = useRef(null);
  const imgCenterRef = useRef(null);
  const imgUpperCenterRef = useRef(null);
  const imgLowerCenterRef = useRef(null);
  const imgLeftRef = useRef(null);
  const imgRightRef = useRef(null);
  const imgUpperLeftRef = useRef(null);
  const imgLowerLeftRef = useRef(null);
  const imgUpperRightRef = useRef(null);
  const imgLowerRightRef = useRef(null);
  const reticleRef = useRef(null);

  // Memoized position change handler (120 FPS high-frequency position sync: animStateRef reads posRef directly)
  const handlePositionChange = useCallback((_newPos) => {
    // 120 FPS high-frequency position sync: animStateRef and rAF tick loop read posRef directly
  }, []);

  // Character Drag-and-Drop system (physics-ready, frictionless, 60/120fps - Disabled in Simple Mode)
  const {
    posRef,
    isHolding,
    isDragging,
    isDraggingRef,
    liftProgress,
    liftProgressRef: hookLiftProgressRef,
    isDisplaced,
    hasDraggedRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    resetPosition,
    position
  } = useDraggableCharacter({
    heroRef: sectionRef,
    characterRef: characterInnerRef,
    stageRef,
    userScale,
    enabled: dragEnabled && !isSimpleMode,
    dragEnabled: dragEnabled && !isSimpleMode,
    dragBoundaryConstrained,
    dragAutoSnapBack,
    onPositionChange: handlePositionChange
  });

  // Keep characterInnerRef scale and transformOrigin in sync reactively
  useEffect(() => {
    if (characterInnerRef.current) {
      characterInnerRef.current.style.transform = `scale(${effectiveScale})`;
      characterInnerRef.current.style.transformOrigin = activeTransformOrigin;
    }
  }, [effectiveScale, activeTransformOrigin]);

  const fallbackLiftProgressRef = useRef(liftProgress);
  fallbackLiftProgressRef.current = liftProgress;
  const liftProgressRef = hookLiftProgressRef || fallbackLiftProgressRef;

  // Tracking state store - initialized with restored cursor coordinates for seamless gaze on reload
  const restoredCursor = getSavedCursorPosition();
  const initialPointerX = restoredCursor?.clientX ?? (typeof window !== 'undefined' ? window.innerWidth / 2 : 500);
  const initialPointerY = restoredCursor?.clientY ?? (typeof window !== 'undefined' ? window.innerHeight / 2 : 400);

  const isInitiallyInsideHero = Boolean(
    restoredCursor &&
    typeof window !== 'undefined' &&
    initialPointerY >= 0 &&
    initialPointerY <= window.innerHeight &&
    initialPointerX >= 0 &&
    initialPointerX <= window.innerWidth
  );

  const initNormX = isInitiallyInsideHero && typeof window !== 'undefined'
    ? Math.max(-0.5, Math.min(0.5, (initialPointerX - window.innerWidth * 0.5) / (window.innerWidth * 0.5)))
    : 0;
  const initNormY = isInitiallyInsideHero && typeof window !== 'undefined'
    ? Math.max(-0.5, Math.min(0.5, (initialPointerY - window.innerHeight * 0.5) / (window.innerHeight * 0.5)))
    : 0;

  const animStateRef = useRef({
    targetNormX: initNormX,
    targetNormY: initNormY,
    currentNormX: initNormX,
    currentNormY: initNormY,
    pointerX: initialPointerX,
    pointerY: initialPointerY,
    activePose: isInitiallyInsideHero ? 'center' : 'idle',
    isHovered: isInitiallyInsideHero,
    hoverWeight: isInitiallyInsideHero ? 1 : 0,
    breathingWeight: 1,
    isPointerInteracting: Boolean(restoredCursor),
    lastPointerTime: restoredCursor ? performance.now() : 0,
    rafId: null
  });

  useEffect(() => {
    if (isInitiallyInsideHero) {
      isInsideHeroRef.current = true;
      if (typeof setIsInsideHero === 'function') {
        setIsInsideHero(true);
      }
    }
  }, [isInitiallyInsideHero, isInsideHeroRef, setIsInsideHero]);

  const isHeroVisibleRef = useRef(true);
  const prevOpsRef = useRef({
    idle: -1,
    center: -1,
    upCenter: -1,
    lowCenter: -1,
    left: -1,
    right: -1,
    upLeft: -1,
    lowLeft: -1,
    upRight: -1,
    lowRight: -1
  });


  // Intelligent progressive loading & warm-up of non-critical character poses after first paint (FCP)
  useEffect(() => {
    const nonCriticalPoses = [
      IMG_CENTER_UP, IMG_LOWER_CENTER, IMG_CENTER_LEFT, IMG_CENTER_RIGHT,
      IMG_CENTER_FRONT, IMG_UPPER_LEFT, IMG_LOWER_LEFT, IMG_UPPER_RIGHT, IMG_LOWER_RIGHT
    ];

    const warmUpCache = () => {
      nonCriticalPoses.forEach((src) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      });
    };

    if ('requestIdleCallback' in window) {
      const handle = window.requestIdleCallback(warmUpCache, { timeout: 1500 });
      return () => window.cancelIdleCallback(handle);
    } else {
      const timer = setTimeout(warmUpCache, 800);
      return () => clearTimeout(timer);
    }
  }, []);

  // Continuous frame-rate independent rAF Animation Loop with delta time
  useEffect(() => {
    let active = true;
    let localRafId = null;
    let lastTime = performance.now();

    if (isSimpleMode) {
      if (stageRef.current) {
        stageRef.current.style.transform = 'none';
      }
      if (bgBackdropRef.current) {
        bgBackdropRef.current.style.transform = 'none';
      }
      if (characterInnerRef.current) {
        characterInnerRef.current.style.transform = `scale(${effectiveScale})`;
        characterInnerRef.current.style.transformOrigin = activeTransformOrigin;
      }
      animStateRef.current.activePose = 'center';
      return () => {
        active = false;
      };
    }

    if (reducedMotion) {
      if (stageRef.current) {
        stageRef.current.style.transform = 'none';
      }
      if (bgBackdropRef.current) {
        bgBackdropRef.current.style.transform = 'none';
      }
      const effectiveOverride = poseOverride !== null
        ? (typeof poseOverride === 'number' ? POSE_INDEX_MAP[poseOverride] : poseOverride)
        : null;
      const p = forcedState || effectiveOverride || (gazeMode === 'fixed' ? (effectiveOverride || 'center') : (isInsideHeroRef.current ? 'center' : 'idle'));
      if (imgIdleRef.current) imgIdleRef.current.style.opacity = (p === 'idle' || p === 'rear-view') ? '1' : '0';
      if (imgCenterRef.current) imgCenterRef.current.style.opacity = (p === 'center' || p === 'center-front') ? '1' : '0';
      if (imgUpperCenterRef.current) imgUpperCenterRef.current.style.opacity = (p === 'upper-center' || p === 'center-upper') ? '1' : '0';
      if (imgLowerCenterRef.current) imgLowerCenterRef.current.style.opacity = (p === 'lower-center' || p === 'center-lower') ? '1' : '0';
      if (imgLeftRef.current) imgLeftRef.current.style.opacity = (p === 'left' || p === 'center-left') ? '1' : '0';
      if (imgRightRef.current) imgRightRef.current.style.opacity = (p === 'right' || p === 'center-right') ? '1' : '0';
      if (imgUpperLeftRef.current) imgUpperLeftRef.current.style.opacity = p === 'upper-left' ? '1' : '0';
      if (imgLowerLeftRef.current) imgLowerLeftRef.current.style.opacity = p === 'lower-left' ? '1' : '0';
      if (imgUpperRightRef.current) imgUpperRightRef.current.style.opacity = p === 'upper-right' ? '1' : '0';
      if (imgLowerRightRef.current) imgLowerRightRef.current.style.opacity = p === 'lower-right' ? '1' : '0';
      animStateRef.current.activePose = p;
      return () => {
        active = false;
      };
    }

    const tick = (currentTime) => {
      if (!active) return;
      const state = animStateRef.current;

      // Viewport culling guard: pause loop when offscreen to eliminate unnecessary GPU/CPU cycles
      if (!isHeroVisibleRef.current) {
        state.rafId = null;
        return;
      }

      // Delta time in seconds, clamped between 1ms and 50ms
      const dt = Math.min(Math.max((currentTime - lastTime) / 1000, 0.001), 0.05);
      lastTime = currentTime;

      // Read mutable refs dynamically to eliminate rAF closure stalling
      const currentGazeMode = gazeModeRef.current;
      const currentPoseOverride = poseOverrideRef.current;
      const isFixedGaze = currentGazeMode === 'fixed';

      // Current drag displacement & liftProgress from draggable character hook
      const dragX = posRef.current?.x || 0;
      const dragY = posRef.current?.y || 0;
      const curLift = typeof liftProgressRef.current === 'number' ? liftProgressRef.current : 0;

      const effectiveOverride = currentPoseOverride !== null
        ? (typeof currentPoseOverride === 'number' ? POSE_INDEX_MAP[currentPoseOverride] : currentPoseOverride)
        : null;
      const activeForcedState = forcedState || effectiveOverride || (isFixedGaze ? (effectiveOverride || 'center') : null);

      // Check gyro state if sensor active on mobile / gyro-enabled devices
      const gState = gyro.gyroStateRef.current;
      const isGyroActive = gState && gState.isActive;

      // Defined head rotation coordinates per pose index / name
      const POSE_TARGET_COORDS = {
        'idle': { x: 0, y: 0 },
        'rear-view': { x: 0, y: 0 },
        'center': { x: 0, y: 0 },
        'center-front': { x: 0, y: 0 },
        'upper-center': { x: 0, y: -0.32 },
        'center-upper': { x: 0, y: -0.32 },
        'lower-center': { x: 0, y: 0.32 },
        'center-lower': { x: 0, y: 0.32 },
        'left': { x: -0.36, y: 0 },
        'center-left': { x: -0.36, y: 0 },
        'right': { x: 0.36, y: 0 },
        'center-right': { x: 0.36, y: 0 },
        'upper-left': { x: -0.32, y: -0.32 },
        'lower-left': { x: -0.32, y: 0.32 },
        'upper-right': { x: 0.32, y: -0.32 },
        'lower-right': { x: 0.32, y: 0.32 }
      };

      if (effectiveOverride && POSE_TARGET_COORDS[effectiveOverride]) {
        // Immediate decisive head rotation clamp for designated pose override
        state.targetNormX = POSE_TARGET_COORDS[effectiveOverride].x;
        state.targetNormY = POSE_TARGET_COORDS[effectiveOverride].y;
        state.isHovered = true;
      } else if (isFixedGaze) {
        state.targetNormX = 0;
        state.targetNormY = 0;
        state.isHovered = false;
      } else if (isGyroActive) {
        // Gyro is primary orientation source on mobile/gyro device unless active touch gesture is occurring
        if (!state.isPointerInteracting) {
          state.targetNormX = gState.normX;
          state.targetNormY = gState.normY;
          state.isHovered = true;
        }
      } else if (state.isPointerInteracting && isInsideHeroRef.current) {
        // Dynamic relative gaze calculation factoring in displaced character center
        const section = sectionRef.current;
        const sW = section?.clientWidth || window.innerWidth || 1920;
        const sH = section?.clientHeight || window.innerHeight || 1080;
        const charCenterX = (sW * 0.5) + dragX;
        const charCenterY = (sH * 0.5) + dragY;
        const relNormX = (state.pointerX - charCenterX) / (sW * 0.5);
        const relNormY = (state.pointerY - charCenterY) / (sH * 0.5);
        state.targetNormX = Math.max(-0.5, Math.min(0.5, relNormX));
        state.targetNormY = Math.max(-0.5, Math.min(0.5, relNormY));
      } else if (!state.isPointerInteracting) {
        // When Gyro is OFF and no pointer interaction is ongoing:
        // Follow pointer if hovered inside hero, otherwise return to idle center (0, 0)
        if (!isInsideHeroRef.current) {
          state.targetNormX = 0;
          state.targetNormY = 0;
          state.isHovered = false;
        }
      }

      // Frame-rate independent exponential damping (lambda = 15.0 for swift, buttery-smooth follow)
      const lerpFactor = 1.0 - Math.exp(-15.0 * dt);
      state.currentNormX += (state.targetNormX - state.currentNormX) * lerpFactor;
      state.currentNormY += (state.targetNormY - state.currentNormY) * lerpFactor;

      // Fast, responsive hover blend: 0 when cursor outside hero, 1 when inside or gyro active
      const targetHover = (state.isHovered || isGyroActive) ? 1 : 0;
      const hoverLerp = 1.0 - Math.exp(-18.0 * dt);
      state.hoverWeight += (targetHover - state.hoverWeight) * hoverLerp;

      const curX = state.currentNormX;
      const curY = state.currentNormY;

      // Directional physical character translation & backdrop parallax shift in gyro / pointer direction
      const isParallaxActive = parallaxTiltEnabledRef.current && !isFixedGaze;
      const charShiftX = isParallaxActive ? curX * 56 : 0;
      const charShiftY = isParallaxActive ? curY * 42 : 0;

      // 1. Organic Idle Breathing Animation (human resting rhythm ~3.8s cycle, ~15 breaths/min)
      let idleOp = Math.max(0, 1 - state.hoverWeight);
      if (activeForcedState) {
        idleOp = (activeForcedState === 'idle' || activeForcedState === 'rear-view') ? 1 : 0;
      }

      // Natural breathing blend: 100% active when idle or when pointer/gyro is resting near center.
      // Smoothly attenuates when actively moving pointer or tilting gyro to edges to prevent abrupt popping.
      const motionMagnitude = Math.min(1, Math.sqrt(curX * curX + curY * curY) / 0.25);
      const targetBreathingWeight = reducedMotion ? 0 : Math.max(idleOp, Math.max(0, 1.0 - motionMagnitude));
      const breathBlendSpeed = 6.0;
      state.breathingWeight = (state.breathingWeight ?? 1) +
        (targetBreathingWeight - (state.breathingWeight ?? 1)) * (1.0 - Math.exp(-breathBlendSpeed * dt));

      const breathCycle = (currentTime / 1000) * ((2 * Math.PI) / 3.8);
      const breathY = Math.sin(breathCycle) * 3.2; // approx. 3.2px rise and fall
      const breathScale = 1.0 + (Math.sin(breathCycle) * 0.006); // approx. 0.6% organic scale breathing

      const currentBreathY = reducedMotion ? 0 : breathY * state.breathingWeight;
      const currentBreathScale = reducedMotion ? 1.0 : Number((1.0 + (breathScale - 1.0) * state.breathingWeight).toFixed(5));

      if (stageRef.current) {
        stageRef.current.style.transform = `translate3d(${(charShiftX + dragX).toFixed(2)}px, ${(charShiftY + currentBreathY + dragY).toFixed(2)}px, 0) scale(${currentBreathScale * (1 + curLift * 0.035)})`;
      }

      if (bgBackdropRef.current) {
        const bgShiftX = isParallaxActive ? -curX * 32 : 0;
        const bgShiftY = isParallaxActive ? -curY * 24 : 0;
        bgBackdropRef.current.style.transform = `translate3d(${bgShiftX.toFixed(2)}px, ${bgShiftY.toFixed(2)}px, 0) scale(1.06)`;
      }

      // 2. Continuous 9-Direction Pose Crossfading with Cubic Hermite Smoothstep
      let centerOp = 0;
      let upCenterOp = 0;
      let lowCenterOp = 0;
      let leftOp = 0;
      let rightOp = 0;
      let upLeftOp = 0;
      let lowLeftOp = 0;
      let upRightOp = 0;
      let lowRightOp = 0;

      if (activeForcedState) {
        centerOp = (activeForcedState === 'center' || activeForcedState === 'center-front') ? 1 : 0;
        upCenterOp = (activeForcedState === 'upper-center' || activeForcedState === 'center-upper') ? 1 : 0;
        lowCenterOp = (activeForcedState === 'lower-center' || activeForcedState === 'center-lower') ? 1 : 0;
        leftOp = (activeForcedState === 'left' || activeForcedState === 'center-left') ? 1 : 0;
        rightOp = (activeForcedState === 'right' || activeForcedState === 'center-right') ? 1 : 0;
        upLeftOp = activeForcedState === 'upper-left' ? 1 : 0;
        lowLeftOp = activeForcedState === 'lower-left' ? 1 : 0;
        upRightOp = activeForcedState === 'upper-right' ? 1 : 0;
        lowRightOp = activeForcedState === 'lower-right' ? 1 : 0;
        state.activePose = activeForcedState;
      } else {
        const smoothstep = (min, max, value) => {
          const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
          return x * x * (3 - 2 * x);
        };

        // 3 Horizontal Zones (Left, Center, Right)
        const colLeft = smoothstep(-0.06, -0.22, curX);
        const colRight = smoothstep(0.06, 0.22, curX);
        const colCenter = Math.max(0, 1 - colLeft - colRight);

        // 3 Vertical Zones (Upper, Middle, Lower)
        const rowUp = smoothstep(-0.06, -0.22, curY);
        const rowDown = smoothstep(0.06, 0.22, curY);
        const rowMid = Math.max(0, 1 - rowUp - rowDown);

        const activeTrackingWeight = state.hoverWeight;

        // Top row
        upLeftOp = colLeft * rowUp * activeTrackingWeight;
        upCenterOp = colCenter * rowUp * activeTrackingWeight;
        upRightOp = colRight * rowUp * activeTrackingWeight;

        // Middle row
        leftOp = colLeft * rowMid * activeTrackingWeight;
        centerOp = colCenter * rowMid * activeTrackingWeight;
        rightOp = colRight * rowMid * activeTrackingWeight;

        // Bottom row
        lowLeftOp = colLeft * rowDown * activeTrackingWeight;
        lowCenterOp = colCenter * rowDown * activeTrackingWeight;
        lowRightOp = colRight * rowDown * activeTrackingWeight;

        const ops = {
          'idle': idleOp,
          'center': centerOp,
          'upper-center': upCenterOp,
          'lower-center': lowCenterOp,
          'left': leftOp,
          'right': rightOp,
          'upper-left': upLeftOp,
          'lower-left': lowLeftOp,
          'upper-right': upRightOp,
          'lower-right': lowRightOp
        };

        let maxOp = -1;
        let domPose = 'idle';
        for (const p in ops) {
          if (ops[p] > maxOp) {
            maxOp = ops[p];
            domPose = p;
          }
        }
        state.activePose = domPose;
      }

      // Apply opacities directly to DOM with dirty-check guard (0 React re-renders, 0 redundant style mutations)
      const prevOps = prevOpsRef.current;
      if (imgIdleRef.current && Math.abs(idleOp - prevOps.idle) > 0.005) {
        imgIdleRef.current.style.opacity = idleOp.toFixed(3);
        prevOps.idle = idleOp;
      }
      if (imgCenterRef.current && Math.abs(centerOp - prevOps.center) > 0.005) {
        imgCenterRef.current.style.opacity = centerOp.toFixed(3);
        prevOps.center = centerOp;
      }
      if (imgUpperCenterRef.current && Math.abs(upCenterOp - prevOps.upCenter) > 0.005) {
        imgUpperCenterRef.current.style.opacity = upCenterOp.toFixed(3);
        prevOps.upCenter = upCenterOp;
      }
      if (imgLowerCenterRef.current && Math.abs(lowCenterOp - prevOps.lowCenter) > 0.005) {
        imgLowerCenterRef.current.style.opacity = lowCenterOp.toFixed(3);
        prevOps.lowCenter = lowCenterOp;
      }
      if (imgLeftRef.current && Math.abs(leftOp - prevOps.left) > 0.005) {
        imgLeftRef.current.style.opacity = leftOp.toFixed(3);
        prevOps.left = leftOp;
      }
      if (imgRightRef.current && Math.abs(rightOp - prevOps.right) > 0.005) {
        imgRightRef.current.style.opacity = rightOp.toFixed(3);
        prevOps.right = rightOp;
      }
      if (imgUpperLeftRef.current && Math.abs(upLeftOp - prevOps.upLeft) > 0.005) {
        imgUpperLeftRef.current.style.opacity = upLeftOp.toFixed(3);
        prevOps.upLeft = upLeftOp;
      }
      if (imgLowerLeftRef.current && Math.abs(lowLeftOp - prevOps.lowLeft) > 0.005) {
        imgLowerLeftRef.current.style.opacity = lowLeftOp.toFixed(3);
        prevOps.lowLeft = lowLeftOp;
      }
      if (imgUpperRightRef.current && Math.abs(upRightOp - prevOps.upRight) > 0.005) {
        imgUpperRightRef.current.style.opacity = upRightOp.toFixed(3);
        prevOps.upRight = upRightOp;
      }
      if (imgLowerRightRef.current && Math.abs(lowRightOp - prevOps.lowRight) > 0.005) {
        imgLowerRightRef.current.style.opacity = lowRightOp.toFixed(3);
        prevOps.lowRight = lowRightOp;
      }

      // 3. Smooth Viewfinder Reticle follow
      if (reticleRef.current && state.isHovered) {
        reticleRef.current.style.transform = `translate3d(${state.pointerX}px, ${state.pointerY}px, 0)`;
      }

      localRafId = requestAnimationFrame(tick);
      state.rafId = localRafId;
    };

    // Viewport Culling: Observe section visibility to eliminate offscreen rAF overdraw
    let observer = null;
    if (typeof IntersectionObserver !== 'undefined' && sectionRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const [entry] = entries;
          const isVisible = entry ? entry.isIntersecting : true;
          isHeroVisibleRef.current = isVisible;
          if (isVisible) {
            if (!animStateRef.current.rafId) {
              lastTime = performance.now();
              localRafId = requestAnimationFrame(tick);
              animStateRef.current.rafId = localRafId;
            }
          } else {
            if (animStateRef.current.rafId) {
              cancelAnimationFrame(animStateRef.current.rafId);
              animStateRef.current.rafId = null;
              localRafId = null;
            }
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(sectionRef.current);
    }

    if (isHeroVisibleRef.current) {
      localRafId = requestAnimationFrame(tick);
      animStateRef.current.rafId = localRafId;
    }

    return () => {
      active = false;
      if (observer) {
        observer.disconnect();
      }
      if (localRafId) {
        cancelAnimationFrame(localRafId);
      }
      if (animStateRef.current.rafId) {
        cancelAnimationFrame(animStateRef.current.rafId);
        animStateRef.current.rafId = null;
      }
    };
  }, [reducedMotion, isSimpleMode, forcedState, gazeMode, poseOverride, gyro.gyroStateRef, effectiveScale, activeTransformOrigin]);

  // Cache section rect and update on resize / scroll with passive listeners
  useEffect(() => {
    updateSectionRect();

    window.addEventListener('resize', updateSectionRect, { passive: true });
    window.addEventListener('scroll', updateSectionRect, { passive: true });

    return () => {
      window.removeEventListener('resize', updateSectionRect);
      window.removeEventListener('scroll', updateSectionRect);
    };
  }, [updateSectionRect]);

  // High-performance passive window pointer tracking (0ms input latency, no React event queue overhead - Disabled in Simple Mode)
  useEffect(() => {
    if (reducedMotion || isSimpleMode) return;

    const handleWindowPointer = (e) => {
      // Touch movement while scrolling must NOT move the character:
      // no gaze/parallax follow from a scrolling finger. Touch only
      // steers the character while a touch-and-hold drag is active.
      const isTouchMove = e.type === 'touchmove' || e.pointerType === 'touch';
      if (isTouchMove && !isDraggingRef?.current) return;

      const clientX = e.clientX ?? (e.touches && e.touches[0]?.clientX);
      const clientY = e.clientY ?? (e.touches && e.touches[0]?.clientY);
      if (clientX === undefined || clientY === undefined) return;

      const state = animStateRef.current;
      state.pointerX = clientX;
      state.pointerY = clientY;
      state.isPointerInteracting = true;
      state.lastPointerTime = performance.now();
      saveCursorPosition(clientX, clientY, false);

      let rect = sectionRectRef.current;
      if (!rect) {
        if (!sectionRef.current) return;
        updateSectionRect();
        rect = sectionRectRef.current;
        if (!rect) return;
      }
      const isInside = (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      );

      const gState = gyro.gyroStateRef.current;
      const isGyroActive = gState && gState.isActive;

      if (isInside !== state.isHovered && !isGyroActive) {
        state.isHovered = isInside;
        isInsideHeroRef.current = isInside;
        if (typeof setIsInsideHero === 'function') {
          setIsInsideHero(isInside);
        }
      } else if (isGyroActive) {
        state.isHovered = true;
        isInsideHeroRef.current = true;
        if (typeof setIsInsideHero === 'function') {
          setIsInsideHero(true);
        }
      }

      if (isInside) {
        const w = rect.width || window.innerWidth || 1920;
        const h = rect.height || window.innerHeight || 1080;
        // oxlint-disable-next-line react-hooks/exhaustive-deps
        const dragX = posRef.current?.x || 0;
        // oxlint-disable-next-line react-hooks/exhaustive-deps
        const dragY = posRef.current?.y || 0;
        const charCenterX = (w * 0.5) + dragX;
        const charCenterY = (h * 0.5) + dragY;
        const relNormX = (clientX - (rect.left + charCenterX)) / (w * 0.5);
        const relNormY = (clientY - (rect.top + charCenterY)) / (h * 0.5);
        state.targetNormX = Math.max(-0.5, Math.min(0.5, relNormX));
        state.targetNormY = Math.max(-0.5, Math.min(0.5, relNormY));
      } else if (isGyroActive) {
        state.targetNormX = gState.normX;
        state.targetNormY = gState.normY;
      } else {
        state.targetNormX = 0;
        state.targetNormY = 0;
      }
    };

    const handlePointerUp = () => {
      const state = animStateRef.current;
      state.isPointerInteracting = false;
      state.lastPointerTime = performance.now();
      const gState = gyro.gyroStateRef.current;
      if (gState && gState.isActive) {
        state.targetNormX = gState.normX;
        state.targetNormY = gState.normY;
        state.isHovered = true;
      }
    };

    window.addEventListener('pointermove', handleWindowPointer, { passive: true });
    window.addEventListener('touchmove', handleWindowPointer, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('touchend', handlePointerUp, { passive: true });
    window.addEventListener('touchcancel', handlePointerUp, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handleWindowPointer);
      window.removeEventListener('touchmove', handleWindowPointer);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('touchend', handlePointerUp);
      window.removeEventListener('touchcancel', handlePointerUp);
    };
  }, [reducedMotion, isSimpleMode, isInsideHeroRef, setIsInsideHero, gyro.gyroStateRef, updateSectionRect]);

  // Floating HUD notification trigger
  const triggerHud = useCallback((customMsg = null, duration = 1500) => {
    setHudMessage(customMsg);
    setShowHudBadge(true);
    if (hudTimerRef.current) {
      clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = setTimeout(() => {
      setShowHudBadge(false);
      setHudMessage(null);
    }, duration);
  }, []);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) {
        clearTimeout(hudTimerRef.current);
      }
    };
  }, []);

  // Scale action buttons with smooth transition
  const handleZoomIn = useCallback(() => {
    setIsTransitioning(true);
    setUserScale(prev => {
      const next = Math.min(2.0, Math.round((prev + 0.10) * 100) / 100);
      if (setCharacterZoom) setCharacterZoom(next);
      return next;
    });
    triggerHud();
  }, [triggerHud, setCharacterZoom]);

  const handleZoomOut = useCallback(() => {
    setIsTransitioning(true);
    setUserScale(prev => {
      const next = Math.max(0.5, Math.round((prev - 0.10) * 100) / 100);
      if (setCharacterZoom) setCharacterZoom(next);
      return next;
    });
    triggerHud();
  }, [triggerHud, setCharacterZoom]);

  const handleReset = useCallback(() => {
    setIsTransitioning(true);
    setUserScale(1.0);
    if (setCharacterZoom) setCharacterZoom(1.0);
    triggerHud();
  }, [triggerHud, setCharacterZoom]);

  // Instantaneous zero-lag slider response
  const handleSliderChange = useCallback((e) => {
    setIsTransitioning(false);
    const val = parseFloat(e.target.value) / 100;
    setUserScale(val);
    if (setCharacterZoom) setCharacterZoom(val);
    triggerHud();
  }, [triggerHud, setCharacterZoom]);

  // Dynamic passive/non-passive touch listener pattern (Point 12) & wheel listener (Disabled in Simple Mode)
  const isPinchingRef = useRef(false);
  const touchDistRef = useRef(null);
  const touchStartScaleRef = useRef(1.0);

  useEffect(() => {
    if (isSimpleMode) return;
    const heroEl = sectionRef.current;
    if (!heroEl) return;

    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.cancelable) e.preventDefault();
        setIsTransitioning(false);
        const delta = -e.deltaY;
        const zoomStep = Math.sign(delta) * Math.min(Math.abs(delta) * 0.002, 0.15);
        setUserScale(prev => {
          const next = Math.min(2.0, Math.max(0.5, Math.round((prev + zoomStep) * 100) / 100));
          if (setCharacterZoom) setCharacterZoom(next);
          return next;
        });
        triggerHud();
      }
    };

    let isTouchMoveAttached = false;

    const handlePinchMove = (e) => {
      if (e.touches.length === 2 && touchDistRef.current) {
        if (e.cancelable) e.preventDefault();
        setIsTransitioning(false);
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const currentDist = Math.hypot(dx, dy);
        if (touchDistRef.current > 0) {
          const ratio = currentDist / touchDistRef.current;
          const targetScale = touchStartScaleRef.current * ratio;
          const clamped = Math.min(2.0, Math.max(0.5, Math.round(targetScale * 100) / 100));
          setUserScale(clamped);
          if (setCharacterZoom) setCharacterZoom(clamped);
          triggerHud();
        }
      }
    };

    const attachTouchMove = () => {
      if (!isTouchMoveAttached) {
        heroEl.addEventListener('touchmove', handlePinchMove, { passive: false });
        isTouchMoveAttached = true;
      }
    };

    const detachTouchMove = () => {
      if (isTouchMoveAttached) {
        heroEl.removeEventListener('touchmove', handlePinchMove);
        isTouchMoveAttached = false;
      }
    };

    const handleTouchStart = (e) => {
      if (e.touches.length === 2) {
        isPinchingRef.current = true;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        touchDistRef.current = Math.hypot(dx, dy);
        touchStartScaleRef.current = userScaleRef.current;
        attachTouchMove();
      }
    };

    const handleTouchEnd = (e) => {
      if (e.touches.length < 2) {
        touchDistRef.current = null;
        detachTouchMove();
        setTimeout(() => {
          isPinchingRef.current = false;
        }, 300);
      }
    };

    heroEl.addEventListener('wheel', handleWheel, { passive: true });
    heroEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    heroEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    heroEl.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      heroEl.removeEventListener('wheel', handleWheel);
      heroEl.removeEventListener('touchstart', handleTouchStart);
      detachTouchMove();
      heroEl.removeEventListener('touchend', handleTouchEnd);
      heroEl.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [isSimpleMode, triggerHud, setCharacterZoom]);

  // Trigger Shutter Snap Action (Disabled in Simple Mode)
  const triggerCapture = useCallback(() => {
    if (isSimpleMode || isPinchingRef.current) return;
    soundFX.playShutter();

    if (!reducedMotion && flashConfettiEnabledRef.current) {
      setIsFlashing(true);
      confetti({
        particleCount: 32,
        spread: 65,
        origin: { y: 0.55 },
        colors: ['#FF3F6C', '#FFA4B6', '#FFF0F3', '#FFD1DC', '#FFE4E8']
      });
    }

    setPhotosCount(prev => prev + 1);

    const activePose = animStateRef.current.activePose;
    if (onPhotoCaptured) {
      const poseMap = {
        'idle': { src: IMG_IDLE, title: 'Rear View (Idle)' },
        'rear-view': { src: IMG_IDLE, title: 'Rear View (Idle)' },
        'center': { src: IMG_CENTER, title: 'Signature Center Front' },
        'center-front': { src: IMG_CENTER, title: 'Signature Center Front' },
        'upper-center': { src: IMG_UPPER_CENTER, title: 'Upper Center Gaze' },
        'center-upper': { src: IMG_UPPER_CENTER, title: 'Upper Center Gaze' },
        'lower-center': { src: IMG_LOWER_CENTER, title: 'Lower Center Glance' },
        'center-lower': { src: IMG_LOWER_CENTER, title: 'Lower Center Glance' },
        'left': { src: IMG_LEFT, title: 'Profile Left Gaze' },
        'center-left': { src: IMG_LEFT, title: 'Profile Left Gaze' },
        'right': { src: IMG_RIGHT, title: 'Profile Right Gaze' },
        'center-right': { src: IMG_RIGHT, title: 'Profile Right Gaze' },
        'upper-left': { src: IMG_UPPER_LEFT, title: 'Upper Left Glance' },
        'lower-left': { src: IMG_LOWER_LEFT, title: 'Lower Left Glance' },
        'upper-right': { src: IMG_UPPER_RIGHT, title: 'Upper Right Glance' },
        'lower-right': { src: IMG_LOWER_RIGHT, title: 'Lower Right Glance' }
      };
      
      const poseData = poseMap[activePose] || poseMap['center'];
      if (announce) {
        announce(`Polaroid snapshot captured: ${poseData.title}`, 'polite');
      }
      
      onPhotoCaptured({
        id: Date.now(),
        state: activePose,
        imageSrc: poseData.src,
        timestamp: formatVintageTimestamp(new Date()),
        title: poseData.title,
        likes: Math.floor(Math.random() * 25) + 10,
        scale: userScaleRef.current
      });
    }

    setTimeout(() => {
      setIsFlashing(false);
    }, 280);
  }, [isSimpleMode, reducedMotion, onPhotoCaptured, announce]);

  return (
    <section
      ref={(el) => {
        sectionRef.current = el;
        if (heroRef) heroRef.current = el;
      }}
      id="hero"
      aria-label="Introduction & Character Tracking"
      onPointerEnter={isSimpleMode ? undefined : () => {
        isInsideHeroRef.current = true;
        if (typeof setIsInsideHero === 'function') {
          setIsInsideHero(true);
        }
        animStateRef.current.isHovered = true;
      }}
      onPointerLeave={isSimpleMode ? undefined : () => {
        const state = animStateRef.current;
        const gState = gyro.gyroStateRef.current;
        if (gState && gState.isActive) {
          state.isHovered = true;
          state.targetNormX = gState.normX;
          state.targetNormY = gState.normY;
        } else {
          isInsideHeroRef.current = false;
          if (typeof setIsInsideHero === 'function') {
            setIsInsideHero(false);
          }
          state.isHovered = false;
          state.targetNormX = 0;
          state.targetNormY = 0;
        }
      }}
      onClick={isSimpleMode ? undefined : (e) => {
        if (hasDraggedRef?.current) {
          e.stopPropagation();
          return;
        }
        if (gyro.permissionState === 'prompt') {
          gyro.requestPermission().then((granted) => {
            if (granted) triggerHud('Gyro Enabled & Active');
          });
          return;
        }
        triggerCapture();
      }}
      className={`relative w-full ${
        isSimpleMode
          ? 'min-h-[75vh] md:min-h-[85vh] py-12 md:py-16'
          : 'h-screen min-h-screen'
      } overflow-hidden select-none bg-[#FAF8F5] dark:bg-[#0B0813] flex items-center justify-center transition-colors duration-300 touch-pan-y ${
        !isSimpleMode && !reducedMotion && customCursorEnabled ? 'cursor-none' : ''
      }`}
      style={{ touchAction: isSimpleMode ? 'auto' : 'pan-y' }}
    >
      {/* 1. Shutter Flash Overlay (Disabled in Simple Mode) */}
      {!isSimpleMode && (
        <div
          className={`fixed inset-0 bg-white z-50 pointer-events-none transition-opacity duration-200 ${
            isFlashing ? 'opacity-95' : 'opacity-0'
          }`}
        />
      )}

      {/* 2. Studio Stage Backdrop Background Layer */}
      <div className="absolute inset-0 w-full h-full pointer-events-none z-0 overflow-hidden select-none" aria-hidden="true">
        <img
          ref={bgBackdropRef}
          src={IMG_BG_HERO}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover object-[center_32%] pointer-events-none select-none will-change-transform dark:brightness-[0.88] dark:contrast-[1.08] transition-[filter] duration-300"
          loading="eager"
          decoding="sync"
        />
        {/* Soft atmospheric overlay for studio depth and contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/10 dark:from-[#0B0813]/70 dark:via-[#0B0813]/20 dark:to-[#0B0813]/40 pointer-events-none transition-colors duration-300" />
      </div>

      {/* 3. Character Stage: In Simple Mode, renders ONLY ONE single image (IMG_CENTER_FRONT) */}
      <div
        ref={stageRef}
        className="absolute inset-0 w-full h-full flex items-center justify-center pointer-events-none z-10 will-change-transform"
        style={{ willChange: isSimpleMode ? 'auto' : 'transform' }}
      >
        <div
          ref={characterInnerRef}
          onPointerDown={isSimpleMode ? undefined : (e) => {
            e.stopPropagation();
            handlePointerDown(e);
          }}
          onPointerMove={isSimpleMode ? undefined : handlePointerMove}
          onPointerUp={isSimpleMode ? undefined : handlePointerUp}
          onPointerCancel={isSimpleMode ? undefined : handlePointerUp}
          onClick={isSimpleMode ? undefined : (e) => {
            if (hasDraggedRef?.current) {
              e.stopPropagation();
              e.preventDefault();
              return;
            }
          }}
          onDoubleClick={isSimpleMode ? undefined : (e) => {
            e.stopPropagation();
            resetPosition();
            triggerHud('Position Centered 🎯');
          }}
          onContextMenu={isSimpleMode ? undefined : (e) => {
            // Long-press on mobile must start the character drag,
            // not open the browser context menu / callout.
            e.preventDefault();
          }}
          className={`relative ${
            isSimpleMode
              ? 'h-[55vh] sm:h-[65vh] md:h-[72vh] aspect-[16/9] w-auto max-w-none flex items-center justify-center select-none pointer-events-none'
              : `h-[74vh] sm:h-[82vh] md:h-full aspect-[16/9] w-auto max-w-none flex items-center justify-center will-change-transform pointer-events-auto select-none touch-pan-y ${
                  isDragging || isHolding
                    ? 'cursor-grabbing'
                    : 'cursor-grab hover:cursor-grab'
                }`
          }`}
          style={{
            // pan-y: a touch starting on the character scrolls the page
            // normally. Only after a touch-and-hold activates the drag
            // does this switch to none (plus the hook blocks touchmove),
            // so the character then follows the finger without scrolling.
            touchAction: isSimpleMode ? 'auto' : (isDragging ? 'none' : 'pan-y'),
            WebkitTouchCallout: 'none',
            transform: `scale(${effectiveScale})`,
            transformOrigin: activeTransformOrigin,
            transition: reducedMotion
              ? 'none'
              : (isTransitioning
                  ? 'transform 350ms cubic-bezier(0.16, 1, 0.3, 1), transform-origin 400ms cubic-bezier(0.16, 1, 0.3, 1)'
                  : 'transform-origin 400ms cubic-bezier(0.16, 1, 0.3, 1)'),
            filter: isSimpleMode
              ? 'contrast(1.04) brightness(1.02)'
              : `contrast(1.04) brightness(1.02) drop-shadow(0 ${Math.round(liftProgress * 28)}px ${Math.round(liftProgress * 32)}px rgba(0,0,0,${(liftProgress * 0.32).toFixed(2)}))`
          }}
          onTransitionEnd={() => setIsTransitioning(false)}
        >
          {isSimpleMode ? (
            <img
              src={IMG_CENTER_FRONT}
              alt="Atul Verma"
              className="w-full h-full object-contain object-center pointer-events-none"
              loading="eager"
              decoding="async"
            />
          ) : (
            <>
              <img
                ref={imgIdleRef}
                src={IMG_REAR}
                alt="Rear View (Idle)"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 1, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgCenterRef}
                src={IMG_CENTER_FRONT}
                alt="Center Front Gaze"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgUpperCenterRef}
                src={IMG_CENTER_UP}
                alt="Upper Center Gaze"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgLowerCenterRef}
                src={IMG_LOWER_CENTER}
                alt="Lower Center Glance"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgLeftRef}
                src={IMG_CENTER_LEFT}
                alt="Profile Left Gaze"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgRightRef}
                src={IMG_CENTER_RIGHT}
                alt="Profile Right Gaze"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgUpperLeftRef}
                src={IMG_UPPER_LEFT}
                alt="Upper Left Glance"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgLowerLeftRef}
                src={IMG_LOWER_LEFT}
                alt="Lower Left Glance"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgUpperRightRef}
                src={IMG_UPPER_RIGHT}
                alt="Upper Right Glance"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
              <img
                ref={imgLowerRightRef}
                src={IMG_LOWER_RIGHT}
                alt="Lower Right Glance"
                className="absolute inset-0 w-full h-full object-contain object-center pointer-events-none"
                style={{ opacity: 0, willChange: 'opacity', transform: 'translateZ(0)' }}
                loading="eager"
                decoding="async"
              />
            </>
          )}
        </div>
      </div>

      {/* 4. Subtle Ambient Light Blend & Seamless Transition to Marquee */}
      <div className="absolute inset-0 shadow-[inset_0_0_120px_rgba(0,0,0,0.12)] dark:shadow-[inset_0_0_120px_rgba(11,8,19,0.7)] pointer-events-none z-0" />
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5]/60 to-transparent dark:from-[#0B0813] dark:via-[#0B0813]/60 pointer-events-none z-0 transition-colors duration-300" />

      {/* 4.5. Floating Zoom HUD Badge (Disabled in Simple Mode) */}
      {!isSimpleMode && showHudBadge && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-40 transition-all duration-200 animate-in fade-in zoom-in-95"
        >
          <div className="px-5 py-2.5 rounded-full bg-[#18181B]/85 dark:bg-[#161122]/95 backdrop-blur-xl border border-white/20 dark:border-[#2D2340] text-white font-mono text-xs sm:text-sm font-semibold shadow-2xl flex items-center gap-2.5 max-w-[92vw] text-center">
            <span className="w-2 h-2 rounded-full bg-[#FF4D6D] animate-ping shrink-0" />
            <span>{hudMessage || `Zoom: ${Math.round(userScale * 100)}%`}</span>
          </div>
        </div>
      )}

      {/* 5. Sleek Camera Focus Reticle (Follows Cursor Smoothly - Disabled in Simple Mode) */}
      {!isSimpleMode && (
        <div
          ref={reticleRef}
          className="fixed top-0 left-0 pointer-events-none z-30 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-300 opacity-60 hidden md:block"
          style={{ willChange: 'transform' }}
        >
          <div className="w-12 h-12 border border-white/80 rounded-xl flex items-center justify-center shadow-xs backdrop-blur-[1px]">
            <div className="w-1.5 h-1.5 rounded-full bg-[#FF4D6D]" />
          </div>
        </div>
      )}

      {/* 6. Reel Element: Bottom Controls Layout */}
      <div className={`absolute bottom-6 sm:bottom-8 left-4 sm:left-6 md:left-12 right-4 sm:right-6 md:right-12 z-20 pointer-events-none flex flex-col md:flex-row md:items-end ${
        isSimpleMode ? 'justify-center sm:justify-start' : 'justify-between'
      } gap-4 md:gap-6`}>
        {/* Row 1 on Mobile / Left Column on Desktop: Clean Typography & Social Icons */}
        <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-2.5 sm:gap-3 pointer-events-auto w-full sm:w-auto">
          {/* Eyebrow Badge & Role Track Badge Pills */}
          <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
            <div
              tabIndex={0}
              data-tts="Status: Available for hire 2026"
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/85 dark:bg-[#161122]/85 backdrop-blur-md border border-[#E7E2D8] dark:border-[#2D2340] text-[#18181B] dark:text-[#F5F2F8] text-[11px] font-bold uppercase tracking-wider shadow-2xs focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full cursor-pointer select-none"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>{t('hero.available', 'Available for hire • 2026')}</span>
            </div>
            {activeTrack?.badge && (
              <div
                tabIndex={0}
                data-tts={`Current track: ${isHindi && activeTrack.badge_hi ? activeTrack.badge_hi : activeTrack.badge}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 dark:bg-[#161122]/80 backdrop-blur-md border border-[#E7E2D8] dark:border-[#2D2340] text-stone-600 dark:text-stone-300 text-[10px] font-mono font-bold shadow-2xs focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full cursor-pointer select-none"
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: activeTrack.accent || '#FF4D6D' }} />
                <span>{isHindi && activeTrack.badge_hi ? activeTrack.badge_hi : activeTrack.badge}</span>
              </div>
            )}
          </div>

          {Boolean(activeTrack?.heroTitle || activeTrack?.heroSubtitle) && (
            <div
              key={activeRole}
              className={`space-y-0.5 transition-all duration-300 ease-out flex flex-col items-center sm:items-start ${
                roleFade ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
              }`}
            >
              {activeTrack?.heroTitle && (
                <h1
                  tabIndex={0}
                  data-tts={`Hero Title: ${isHindi && activeTrack.heroTitle_hi ? activeTrack.heroTitle_hi : activeTrack.heroTitle}`}
                  className="text-xl sm:text-2xl md:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F5] tracking-tight leading-tight font-['Outfit',sans-serif] drop-shadow-xs transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-lg px-1 -mx-1"
                >
                  {isHindi && activeTrack.heroTitle_hi ? activeTrack.heroTitle_hi : activeTrack.heroTitle}
                </h1>
              )}
              {activeTrack?.heroSubtitle && (
                <p
                  tabIndex={0}
                  data-tts={`Hero Subtitle: ${isHindi && activeTrack.heroSubtitle_hi ? activeTrack.heroSubtitle_hi : activeTrack.heroSubtitle}`}
                  className="text-sm sm:text-base md:text-lg font-semibold text-[#27272A] dark:text-stone-300 tracking-tight drop-shadow-2xs transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-lg px-1 -mx-1"
                >
                  {isHindi && activeTrack.heroSubtitle_hi ? activeTrack.heroSubtitle_hi : activeTrack.heroSubtitle}
                </p>
              )}
            </div>
          )}

          {/* Small Circular Social Icons (Notion, GitHub, LinkedIn, YouTube, Facebook, Instagram, Twitter) */}
          <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap pt-0.5 sm:pt-1">
            {/* Notion */}
            <a
              href="#"
              aria-label="Visit Notion Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#18181B]/80 dark:hover:bg-[#27272A] backdrop-blur-md border border-[#E7E2D8] dark:border-stone-800 shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-stone-200 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="Notion"
            >
              <NotionIcon className="w-4 h-4" />
            </a>

            {/* GitHub */}
            <a
              href="#"
              aria-label="Visit GitHub Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#18181B]/80 dark:hover:bg-[#27272A] backdrop-blur-md border border-[#E7E2D8] dark:border-stone-800 shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-stone-200 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="GitHub (Coming Soon)"
            >
              <GithubIcon className="w-4 h-4" />
            </a>

            {/* LinkedIn */}
            <a
              href="#"
              aria-label="Visit LinkedIn Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#18181B]/80 dark:hover:bg-[#27272A] backdrop-blur-md border border-[#E7E2D8] dark:border-stone-800 shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-stone-200 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="LinkedIn"
            >
              <LinkedinIcon className="w-4 h-4" />
            </a>

            {/* YouTube */}
            <a
              href="#"
              aria-label="Visit YouTube Channel"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#18181B]/80 dark:hover:bg-[#27272A] backdrop-blur-md border border-[#E7E2D8] dark:border-stone-800 shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-stone-200 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="YouTube"
            >
              <YoutubeIcon className="w-4 h-4" />
            </a>

            {/* Facebook */}
            <a
              href="#"
              aria-label="Visit Facebook Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#18181B]/80 dark:hover:bg-[#27272A] backdrop-blur-md border border-[#E7E2D8] dark:border-stone-800 shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-stone-200 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="Facebook"
            >
              <FacebookIcon className="w-4 h-4" />
            </a>

            {/* Instagram */}
            <a
              href="#"
              aria-label="Visit Instagram Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#161122]/85 dark:hover:bg-[#201830] backdrop-blur-md border border-[#E7E2D8] dark:border-[#2D2340] shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-[#A99EBA] hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="Instagram"
            >
              <InstagramIcon className="w-4 h-4" />
            </a>

            {/* X / Twitter */}
            <a
              href="#"
              aria-label="Visit X (formerly Twitter) Profile"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="w-8 h-8 rounded-full bg-white/85 hover:bg-white dark:bg-[#161122]/85 dark:hover:bg-[#201830] backdrop-blur-md border border-[#E7E2D8] dark:border-[#2D2340] shadow-2xs hover:shadow-md flex items-center justify-center text-[#18181B] dark:text-[#A99EBA] hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] hover:scale-110 active:scale-95 transition-all focus-visible:ring-2 focus-visible:ring-[#FF4D6D] dark:focus-visible:ring-[#FF4D6D] focus-visible:ring-offset-2 focus-visible:outline-hidden rounded-full"
              title="X (formerly Twitter)"
            >
              <TwitterIcon className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* Row 2 on Mobile / Right Column on Desktop: Camera Controls, Gyro Pill & Scale Pill (Disabled in Simple Mode) */}
        {!isSimpleMode && (
          <div className="flex items-center justify-center self-center md:self-auto md:justify-end flex-wrap sm:flex-nowrap gap-2 sm:gap-3 pointer-events-auto w-full sm:w-auto">
          {/* Gyro Sensor & Tilt-Scroll Control Pill (Available in all modes: Desktop, Tablet & Mobile) */}
          {gyro.isSupported && (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="bg-white/80 dark:bg-[#161122]/85 backdrop-blur-xl border border-white/90 dark:border-[#2D2340] shadow-md rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 text-[#18181B] dark:text-[#F5F2F8] max-w-full transition-colors duration-300"
            >
              {/* Gyro Sensor Activation & Toggle Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (gyro.permissionState === 'prompt') {
                    gyro.requestPermission().then((granted) => {
                      if (granted) {
                        triggerHud('Gyroscope Tracking ON: Active & Calibrated');
                      } else {
                        triggerHud('Gyroscope Permission Denied');
                      }
                    });
                  } else {
                    const nextActive = gyro.toggleGyroTracking();
                    if (nextActive) {
                      triggerHud('Gyroscope Tracking ON: Active & Calibrated');
                    } else {
                      triggerHud('Gyroscope Tracking OFF: Switched to Cursor/Idle mode');
                    }
                  }
                }}
                aria-label={
                  gyro.permissionState === 'prompt'
                    ? 'Enable Gyroscope Tracking'
                    : gyro.permissionState === 'denied'
                      ? 'Gyroscope Blocked'
                      : gyro.isActive
                        ? 'Disable Gyroscope Tracking'
                        : 'Enable Gyroscope Tracking'
                }
                title={
                  gyro.permissionState === 'prompt'
                    ? 'Enable Gyroscope Tracking'
                    : gyro.permissionState === 'denied'
                      ? 'Gyroscope Permission Denied in Browser'
                      : gyro.isActive
                        ? 'Click to turn Gyro OFF (revert to cursor/idle)'
                        : 'Click to turn Gyro ON (tilt tracking)'
                }
                className="flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] active:scale-95 transition-all cursor-pointer"
              >
                <Compass className={`w-3.5 h-3.5 text-[#FF4D6D] ${gyro.isActive ? 'animate-spin-slow' : 'opacity-60'}`} />
                <span>
                  {gyro.permissionState === 'prompt'
                    ? 'Enable Gyro'
                    : gyro.permissionState === 'denied'
                      ? 'Gyro Blocked'
                      : gyro.isActive
                        ? 'Gyro ON'
                        : 'Gyro OFF'}
                </span>
                {gyro.isActive ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-stone-300 dark:bg-stone-600" />
                )}
              </button>

              {/* Recalibrate button accessible when Gyro is ON */}
              {gyro.isActive && (
                <>
                  <div className="w-[1px] h-3 bg-stone-200 dark:bg-stone-700" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      gyro.recalibrate();
                      triggerHud('Gyroscope Recalibrated: Baseline 0°');
                    }}
                    aria-label="Recalibrate Gyroscope baseline angle"
                    title="Recalibrate current tilt angle as resting center (0°)"
                    className="text-[9px] sm:text-[10px] font-semibold text-stone-500 dark:text-stone-400 hover:text-[#FF3F6C] dark:hover:text-[#FF4D6D] px-1 py-0.5 rounded transition-all cursor-pointer"
                  >
                    Calibrate
                  </button>
                </>
              )}

              <div className="w-[1px] h-3 bg-stone-200 dark:bg-stone-700" />

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const willBeActive = !gyro.isGyroScrollActive;
                  gyro.toggleGyroScroll();
                  if (willBeActive) {
                    triggerHud('Tilt Scroll ON: Tilt phone forward to scroll down, backward to scroll up', 3000);
                  } else {
                    triggerHud('Tilt Scroll OFF: Screen locked, only character follows tilt', 2500);
                  }
                }}
                aria-label="Toggle Gyro Tilt Scroll"
                title={
                  gyro.isGyroScrollActive
                    ? 'Tilt Scroll: ON (Tilt device in any direction to scroll)'
                    : 'Tilt Scroll: OFF'
                }
                className={`text-[9px] sm:text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full transition-all cursor-pointer flex items-center gap-1 ${
                  gyro.isGyroScrollActive
                    ? `bg-[#18181B] dark:bg-stone-200 text-white dark:text-[#18181B] shadow-2xs ${gyro.activeScrollDir ? 'ring-1 ring-[#FF4D6D] animate-pulse' : 'ring-1 ring-emerald-500/50'}`
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 hover:text-[#18181B] dark:hover:text-stone-200'
                }`}
              >
                {!gyro.isGyroScrollActive
                  ? 'Scroll OFF'
                  : gyro.activeScrollDir === 'down-right'
                    ? 'Scroll ON ↘'
                    : gyro.activeScrollDir === 'down-left'
                      ? 'Scroll ON ↙'
                      : gyro.activeScrollDir === 'up-right'
                        ? 'Scroll ON ↗'
                        : gyro.activeScrollDir === 'up-left'
                          ? 'Scroll ON ↖'
                          : gyro.activeScrollDir?.includes('down')
                            ? 'Scroll ON ↓'
                            : gyro.activeScrollDir?.includes('up')
                              ? 'Scroll ON ↑'
                              : gyro.activeScrollDir?.includes('left')
                                ? 'Scroll ON ←'
                                : gyro.activeScrollDir?.includes('right')
                                  ? 'Scroll ON →'
                                  : 'Scroll ON'}
                {gyro.isGyroScrollActive && !gyro.activeScrollDir && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </button>
            </div>
          )}

          {/* Sleek Frosted Glass Scale Pill */}
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="bg-white/80 dark:bg-[#161122]/85 backdrop-blur-xl border border-white/90 dark:border-[#2D2340] shadow-md rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 text-[#18181B] dark:text-[#F5F2F8] max-w-full transition-colors duration-300"
          >
            {/* [-] button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleZoomOut();
              }}
              disabled={userScale <= 0.5}
              aria-label="Decrease scale"
              title="Decrease scale (-10%)"
              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 text-[#18181B] dark:text-stone-200 transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            {/* Custom slider */}
            <input
              type="range"
              min="50"
              max="200"
              step="5"
              value={Math.round(userScale * 100)}
              onChange={(e) => {
                e.stopPropagation();
                handleSliderChange(e);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              aria-label="Character scale slider"
              className="w-14 sm:w-20 h-1.5 bg-stone-200/80 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-[#18181B] dark:accent-[#FF4D6D] focus:outline-none shrink-1"
            />

            {/* [+] button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleZoomIn();
              }}
              disabled={userScale >= 2.0}
              aria-label="Increase scale"
              title="Increase scale (+10%)"
              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 text-[#18181B] dark:text-stone-200 transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            {/* '100%' Reset button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleReset();
              }}
              aria-label="Reset scale to 100%"
              title="Reset scale to 100%"
              className="px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-mono font-bold bg-stone-100/90 dark:bg-stone-800 hover:bg-stone-200/90 dark:hover:bg-stone-700 active:scale-95 text-[#18181B] dark:text-stone-200 transition-all border border-stone-200/60 dark:border-stone-700 cursor-pointer shrink-0"
            >
              100%
            </button>

            {/* Re-center Character Button (🎯) - Visible when character is displaced */}
            {isDisplaced && (
              <>
                <div className="w-[1px] h-3 bg-stone-200 dark:bg-stone-700 shrink-0" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    resetPosition();
                    triggerHud('Position Centered 🎯');
                  }}
                  aria-label="Reset Character Position (🎯)"
                  title="Reset Character Position (🎯)"
                  className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-mono font-bold bg-[#FF4D6D]/15 dark:bg-[#FF4D6D]/25 hover:bg-[#FF4D6D]/25 text-[#FF3F6C] dark:text-[#FF4D6D] border border-[#FF4D6D]/30 active:scale-95 transition-all cursor-pointer shrink-0 animate-in fade-in zoom-in-95 duration-200"
                >
                  <Target className="w-3 h-3 text-[#FF4D6D] animate-spin-slow" />
                  <span>{t('hero.centerTarget', 'Center')}</span>
                </button>
              </>
            )}
          </div>

          {/* 'Shoot a look' Icon-Only Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerCapture();
            }}
            aria-label={isHindi ? 'एक नज़र देखें' : 'Shoot a look photo'}
            title={isHindi ? 'एक नज़र देखें 📸' : 'Shoot a look'}
            className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center bg-[#18181B] hover:bg-black dark:bg-[#201830] dark:hover:bg-[#2D2340] text-white backdrop-blur-xl shadow-lg shadow-black/15 hover:shadow-xl hover:scale-105 active:scale-95 transition-all group border border-white/20 dark:border-[#2D2340] cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4 sm:w-5 sm:h-5 text-white transition-transform group-hover:scale-110" />
            {photosCount === 0 && (
              <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-2 h-2 rounded-full bg-[#FF4D6D] animate-pulse pointer-events-none" />
            )}
            {photosCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-[#FF4D6D] text-white text-[9px] sm:text-[10px] font-mono font-bold min-w-4 sm:min-w-5 h-4 sm:h-5 px-1 rounded-full flex items-center justify-center shadow-md border-2 border-[#FAF8F5] dark:border-[#0B0813] pointer-events-none">
                {photosCount}
              </span>
            )}
          </button>

          {/* 'View Moments' Icon-Only Button */}
          <a
            href="#gallery"
            onClick={(e) => e.stopPropagation()}
            aria-label={isHindi ? 'स्मृतियाँ देखें' : 'View Moments'}
            title={isHindi ? 'स्मृतियाँ देखें' : 'View Moments'}
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center bg-white/90 hover:bg-white dark:bg-[#161122]/90 dark:hover:bg-[#201830] text-[#18181B] dark:text-[#F5F2F8] backdrop-blur-xl border border-[#E7E2D8] dark:border-[#2D2340] shadow-xs hover:shadow-md hover:scale-105 active:scale-95 transition-all group cursor-pointer shrink-0"
          >
            <Images className="w-4 h-4 sm:w-5 sm:h-5 text-[#FF4D6D] transition-transform group-hover:scale-110" />
          </a>
        </div>
        )}
      </div>
    </section>
  );
}

export default React.memo(HeroSection);
