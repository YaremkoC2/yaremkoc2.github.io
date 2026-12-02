// Shared nav + footer for every page. Edit LINKS here to change the nav everywhere.
// Pages include an element with id="site-nav" (and optionally id="site-footer")
// and load this script right after them, so the nav is in place before first paint.
(() => {
  const LINKS = [
    { href: "projects.html", label: "Projects", img: "img/code.png" },
    { href: "https://github.com/YaremkoC2", label: "GitHub", img: "img/github.png" },
    { href: "cyaremko_resume.pdf", label: "Resume", img: "img/resume.png", newTab: true },
    { href: "https://linkedin.com/in/cole-yaremko-562261334", label: "LinkedIn", img: "img/LinkedIn.png" },
    { href: "about.html", label: "About Me", img: "img/user.png" },
    { href: "lab.html", label: "Lab", img: "img/lab.png" },
  ];

  const EMAIL = "yaremkoc2@gmail.com";

  const page = location.pathname.split("/").pop() || "index.html";

  const nav = document.getElementById("site-nav");
  if (nav) {
    for (const link of LINKS) {
      if (link.href === page) continue; // don't link to the page you're on
      const external = /^https?:/.test(link.href);
      const a = document.createElement("a");
      a.className = "navBox";
      a.href = link.href;
      if (external || link.newTab) {
        a.target = "_blank";
        a.rel = "noopener";
      }
      const img = document.createElement("img");
      img.src = link.img;
      img.alt = "";
      img.className = "navImg";
      const label = document.createElement("p");
      label.textContent = link.label;
      a.append(img, label);
      nav.appendChild(a);
    }
  }

  const footer = document.getElementById("site-footer");
  if (footer) {
    footer.innerHTML =
      `© ${new Date().getFullYear()} Cole Yaremko. All rights reserved. ` +
      `<a href="mailto:${EMAIL}">${EMAIL}</a> · <a href="credits.html">Credits</a>`;
  }
})();
