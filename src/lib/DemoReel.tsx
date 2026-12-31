import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import brand from "../brand.config";
import { fadeUp } from "./motion";

/** Vertical demo reel shown under the homepage hero CTA. The file is a
 *  9:16 social clip that already contains a phone UI, so the outer chrome
 *  is a simple device bezel rather than a second nested phone. */
export default function DemoReel() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [playing, setPlaying] = useState(false);
  const { heading, caption, videoSrc, posterSrc } = brand.demoReel;

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldLoad) return;
    const video = videoRef.current;
    if (!video) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;

    if (reduceMotion) {
      setNeedsTap(true);
      return;
    }

    const attempt = video.play();
    if (attempt) {
      attempt
        .then(() => {
          setPlaying(true);
          setNeedsTap(false);
        })
        .catch(() => {
          setNeedsTap(true);
          setPlaying(false);
        });
    }
  }, [shouldLoad]);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!shouldLoad) {
      setShouldLoad(true);
      return;
    }
    if (video.paused) {
      video.muted = true;
      void video.play().then(() => {
        setPlaying(true);
        setNeedsTap(false);
      });
    } else {
      video.pause();
      setPlaying(false);
      setNeedsTap(true);
    }
  };

  return (
    <motion.section
      variants={fadeUp}
      className="mb-10 sm:mb-12"
      aria-labelledby="demo-reel-heading"
    >
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h2
          id="demo-reel-heading"
          className="font-grotesk text-xl sm:text-2xl font-bold text-[#213856] tracking-tight [text-wrap:balance]"
        >
          {heading}
        </h2>
        <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
          {caption}
        </p>
      </div>

      <div className="flex justify-center">
        <div
          ref={wrapRef}
          className="relative w-[min(100%,280px)] sm:w-[300px] lg:w-[320px]"
        >
          {/* Phone-style bezel */}
          <div className="relative rounded-[2.15rem] bg-[#0b1220] p-[9px] shadow-[0_24px_50px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/20">
            <button
              type="button"
              onClick={togglePlayback}
              className="relative block w-full overflow-hidden rounded-[1.7rem] bg-[#0b1220] aspect-[9/16] focus:outline-none focus-visible:ring-2 focus-visible:ring-champ-500 focus-visible:ring-offset-2"
              aria-label={
                playing
                  ? "Pause the medspa demo video"
                  : "Play the medspa demo video"
              }
            >
              <img
                src={posterSrc}
                alt=""
                width={1080}
                height={1920}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                  playing ? "opacity-0" : "opacity-100"
                }`}
              />
              {shouldLoad && (
                <video
                  ref={videoRef}
                  className="absolute inset-0 h-full w-full object-cover"
                  poster={posterSrc}
                  muted
                  loop
                  playsInline
                  preload="none"
                  autoPlay
                  onPlay={() => {
                    setPlaying(true);
                    setNeedsTap(false);
                  }}
                  onPause={() => setPlaying(false)}
                >
                  <source src={videoSrc} type="video/mp4" />
                </video>
              )}
              {(needsTap || !playing) && (
                <span className="absolute inset-0 grid place-items-center bg-slate-950/20">
                  <span className="pulse-glow grid h-14 w-14 place-items-center rounded-full btn-primary">
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="white"
                      aria-hidden
                    >
                      {playing ? (
                        <>
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </>
                      ) : (
                        <path d="M8 5.5v13l11-6.5z" />
                      )}
                    </svg>
                  </span>
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      <noscript>
        <div className="mt-4 flex justify-center">
          <video
            className="w-[min(100%,280px)] rounded-[1.7rem]"
            src={videoSrc}
            poster={posterSrc}
            muted
            loop
            playsInline
            controls
            preload="none"
          />
        </div>
      </noscript>
    </motion.section>
  );
}
