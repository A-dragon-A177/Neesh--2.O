import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { NeeshLogo } from "@/components/NeeshLogo";
import { SCENES } from "@/content/landing";
import { SPRITE } from "./sprite";
import "./landing3d.css";

const SHOTS = import.meta.glob<string>("../../assets/landing3d/{feed,page,aud}.webp", { eager: true, import: "default" });

export const Icon = ({ id }: { id: string }) => (
  <svg className="i" aria-hidden="true">
    <use href={`#l3-${id}`} />
  </svg>
);

/** The blue words in a title. */
export const Title = ({ parts }: { parts: string[] }) => (
  <>
    {parts[0]}
    <b>{parts[1]}</b>
    {parts[2]}
  </>
);

// The 3D code is large. On the home page it starts loading at once; other pages never load it.
const loadStory = () => import("./story.js");
if (window.location.pathname === "/") loadStory().catch(() => {});

interface Props {
  signedIn: boolean;
  /** Everything after the 3D scenes. */
  children: ReactNode;
}

/** The home page: a 3D story you scroll through, then normal sections. The words are in content/landing.ts. */
export function LandingStory({ signedIn, children }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("l3d-page");
    let stop = () => {};
    let left = false;
    loadStory()
      .then(({ startStory }) => {
        if (!left && root.current) stop = startStory(root.current);
      })
      .catch(() => root.current?.classList.add("flat"));
    return () => {
      left = true;
      stop();
      document.documentElement.classList.remove("l3d-page");
    };
  }, []);

  const post = (
    <Link className="btn g" to="/onboarding/founder">
      <Icon id="fire" />
      Post a Spark for Free
    </Link>
  );
  const buttons: Record<string, ReactNode> = {
    top: (
      <>
        {post}
        <a className="btn w" href={signedIn ? "#workspace" : "#spotlight"}>
          <Icon id="down" />
          {signedIn ? "Go to your startups" : "See how it works"}
        </a>
      </>
    ),
    stage: (
      <>
        {post}
        <Link className="btn w" to="/spotlight">
          <Icon id="find" />
          Discover startups
        </Link>
      </>
    ),
  };

  return (
    <div className="l3d" ref={root}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE }} />
      <a className="skip" href="#ways">
        Skip the story
      </a>
      <div className="gl" aria-hidden="true" />
      <div className="tips" aria-hidden="true" />
      <nav className="bar" aria-label="Main">
        <a href="#top" aria-label="Neesh, top of the page" className="mr-auto">
          <NeeshLogo onDark />
        </a>
        <Link className="l" to="/spotlight">Spotlights</Link>
        <Link className="l" to="/pitches">Pitches</Link>
        <Link className="l" to="/sparks">Sparks</Link>
        <a className="l" href="#ways">How it works</a>
        <Link className="side" to={signedIn ? "/dashboard/founder" : "/login"}>{signedIn ? "My space" : "Sign in"}</Link>
        <Link className="btn g" to="/onboarding/founder">{signedIn ? "Post a Spark" : "Get started"}</Link>
      </nav>
      <main>
        {SCENES.map((s, i) => {
          const H = i === 0 ? "h1" : "h2";
          return (
            <section key={s.id} id={s.id} className={`scene${i === 0 ? " first" : ""}${s.middle ? " mid" : ""}`}>
              <div className="pin">
                <div className="say">
                  {s.label && (
                    <span className="tag">
                      {s.icon && <Icon id={s.icon} />}
                      {s.label}
                    </span>
                  )}
                  <H>
                    <Title parts={s.title} />
                  </H>
                  <p>{s.text}</p>
                  {s.note && <p className="note">{s.note}</p>}
                  {s.points && (
                    <ul className="pts">
                      {s.points.map((p) => (
                        <li key={p}>
                          <Icon id="ok" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  )}
                  {buttons[s.id] && <div className="row">{buttons[s.id]}</div>}
                </div>
                {s.shot && <img className="shot" src={SHOTS[`../../assets/landing3d/${s.shot.name}.webp`]} alt={s.shot.alt} loading="lazy" />}
              </div>
            </section>
          );
        })}
        <div className="after" id="ways">
          {children}
        </div>
      </main>
      <nav className="rail" aria-label="Story">
        {SCENES.map((s) => (
          <a key={s.id} href={`#${s.id}`} aria-label={s.title.join("")} />
        ))}
      </nav>
    </div>
  );
}
