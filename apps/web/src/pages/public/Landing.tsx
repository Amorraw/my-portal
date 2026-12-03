// Marketing landing page shown at "/" to signed-out visitors. Feature copy is
// pulled from the app's own section guides (nav/sectionGuides.ts) rather than
// written separately, so the pitch can never drift from what the app does.
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { NAV_SECTIONS, type NavSection } from "../../nav/stages";
import { guideFor, type SectionGuide } from "../../nav/sectionGuides";
import Icon from "../../components/Icon";
import "./PublicPages.css";

interface StageDatum {
  section: NavSection;
  guide: SectionGuide | undefined;
  pageNames: string[];
}

// Computed once at module load — NAV_SECTIONS is static, so there is no need
// to recompute this per render, and both the visible card and the hidden
// measuring copies below read from the same array.
const STAGE_DATA: StageDatum[] = NAV_SECTIONS.map(section => ({
  section,
  guide: guideFor(section.id),
  pageNames: section.stages.flatMap(s => s.items.map(i => i.label)),
}));

const STAGE_COUNT = STAGE_DATA.length;

// The card's inner content, shared by the one visible card and the six hidden
// copies used only to measure height — keeping them byte-identical is what
// makes the measurement accurate.
function FeatureCardContent({ data }: { data: StageDatum }) {
  const { section, guide, pageNames } = data;
  return (
    <>
      <span className="landing-feature-step">{section.step}</span>
      <h3>{section.label}</h3>
      <p className="landing-feature-caption">{section.caption}</p>
      {guide && <p className="landing-feature-blurb">{guide.paragraphs[0].text}</p>}
      <ul className="landing-feature-pages">
        {pageNames.map(name => <li key={name}>{name}</li>)}
      </ul>
    </>
  );
}

export default function Landing() {
  // The six-stage tour starts hidden — "See how it works" reveals it, which is
  // most of what keeps this page short. The same button toggles it: a second
  // click collapses it again, back to exactly how the page first loaded (see
  // toggleFeatures below). The header's brand link does the same thing from
  // outside this component, by reloading the page (see PublicLayout).
  const [revealed, setRevealed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const featuresRef = useRef<HTMLElement>(null);

  // Every stage's card is rendered once, off-screen, at the exact width the
  // real card will have, and its natural height measured — the tallest of the
  // six becomes a fixed height applied to the one visible card. This is what
  // keeps the arrows and dots from shifting position as you click through:
  // the card is always the same size, whichever stage is showing.
  const measureWrapperRef = useRef<HTMLDivElement>(null);
  const measureRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [cardHeight, setCardHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!revealed) return;
    const measure = () => {
      const heights = measureRefs.current.map(el => el?.getBoundingClientRect().height ?? 0);
      const max = Math.max(...heights, 0);
      if (max > 0) setCardHeight(max);
    };
    measure();
    // Re-measure on resize too: the carousel's width (and so its wrapping,
    // and so its height) changes at the mobile breakpoint and on window resize.
    const wrapper = measureWrapperRef.current;
    if (!wrapper) return;
    const ro = new ResizeObserver(measure);
    ro.observe(wrapper);
    return () => ro.disconnect();
  }, [revealed]);

  const toggleFeatures = () => {
    if (revealed) {
      // Collapse back to exactly the first-load state: hidden, first stage,
      // and re-measured from scratch if revealed again.
      setRevealed(false);
      setActiveIndex(0);
      setCardHeight(null);
      return;
    }
    setRevealed(true);
    // The section isn't in the DOM yet, so wait a frame for React to mount it
    // before scrolling.
    requestAnimationFrame(() => featuresRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const goPrev = () => setActiveIndex(i => (i - 1 + STAGE_COUNT) % STAGE_COUNT);
  const goNext = () => setActiveIndex(i => (i + 1) % STAGE_COUNT);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); goPrev(); }
    if (e.key === "ArrowRight") { e.preventDefault(); goNext(); }
  };

  return (
    <div className="public-page landing-page">
      <section className="landing-hero">
        <h1>Take your personal finances from scattered to sorted.</h1>
        <p className="landing-hero-sub">
          One Canadian personal finance app that walks you through the whole order of
          operations — from tracking what you own, to killing debt, to sheltering what
          you grow from tax — so you always know what to do next.
        </p>
        <div className="landing-cta-row">
          <Link to="/login?mode=register" className="landing-cta-primary">
            Get started — it's free
          </Link>
          <button type="button" onClick={toggleFeatures} className="landing-cta-secondary">
            See how it works
          </button>
        </div>
      </section>

      {revealed && (
        <section ref={featuresRef} className="landing-features">
          <h2>Six stages. One order that actually makes sense.</h2>
          <p className="landing-features-intro">
            Most apps dump every tool on one dashboard and leave you to guess where to
            start. This one is built around the order your finances actually improve
            in — each stage below depends on the one before it, so the next sensible
            action is always the next thing on the list.
          </p>

          {/* Hidden copies of every stage's card, laid out at the same width as
              the real one, solely to measure the tallest one. Never shown, never
              interactive, taken out of layout entirely (position: absolute) so
              it adds no space to the page. */}
          <div className="landing-carousel-measure" ref={measureWrapperRef} aria-hidden="true">
            {STAGE_DATA.map((data, i) => (
              <div className="landing-carousel-track" key={data.section.id}>
                <span className="landing-carousel-arrow" />
                <div className="landing-feature-card" ref={el => { measureRefs.current[i] = el; }}>
                  <FeatureCardContent data={data} />
                </div>
                <span className="landing-carousel-arrow" />
              </div>
            ))}
          </div>

          <div
            className="landing-carousel"
            role="group"
            aria-roledescription="carousel"
            aria-label="The six stages"
            tabIndex={0}
            onKeyDown={handleKeyDown}
          >
            <div className="landing-carousel-track">
              <button
                type="button"
                className="landing-carousel-arrow"
                onClick={goPrev}
                aria-label="Previous stage"
              >
                <Icon name="ChevronLeft" size={18} />
              </button>

              <div
                className="landing-feature-card"
                key={STAGE_DATA[activeIndex].section.id}
                style={cardHeight ? { minHeight: cardHeight } : undefined}
              >
                <FeatureCardContent data={STAGE_DATA[activeIndex]} />
              </div>

              <button
                type="button"
                className="landing-carousel-arrow"
                onClick={goNext}
                aria-label="Next stage"
              >
                <Icon name="ChevronRight" size={18} />
              </button>
            </div>

            <div className="landing-carousel-dots">
              {STAGE_DATA.map((data, i) => (
                <button
                  key={data.section.id}
                  type="button"
                  className={`landing-carousel-dot${i === activeIndex ? " active" : ""}`}
                  aria-label={`Stage ${i + 1}: ${data.section.label}`}
                  aria-current={i === activeIndex ? "true" : undefined}
                  onClick={() => setActiveIndex(i)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="landing-why">
        <h2>Why people use it</h2>
        <div className="landing-why-grid">
          <div className="landing-why-item">
            <Icon name="ShieldCheck" size={28} />
            <h3>Built for Canada</h3>
            <p>TFSA, RRSP, FHSA and RESP tracking, CPP/OAS-aware retirement projections, and provincial tax context — not a generic template.</p>
          </div>
          <div className="landing-why-item">
            <Icon name="TrendingDown" size={28} />
            <h3>Debt handled first</h3>
            <p>Avalanche and snowball payoff plans compared side by side, because guaranteed interest savings beat a maybe on an investment.</p>
          </div>
          <div className="landing-why-item">
            <Icon name="Compass" size={28} />
            <h3>Always a next step</h3>
            <p>Every page tells you where it sits in the order of operations and what comes after it, so you're never staring at a dashboard wondering what to do.</p>
          </div>
        </div>
      </section>

      <section className="landing-final-cta">
        <h2>Ready to see where you actually stand?</h2>
        <p>Free to start. No credit card, no obligation.</p>
        <Link to="/login?mode=register" className="landing-cta-primary">
          Create your free account
        </Link>
      </section>
    </div>
  );
}
