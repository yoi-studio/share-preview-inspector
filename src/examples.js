// Example pages for the one-click buttons. Ledgerline is a made-up company on
// the reserved .example domain. The image is hosted with this site so that
// "Load image" has something real to show once the site is deployed.

export const EXAMPLE_IMAGE =
  'https://yoi-studio.github.io/share-preview-inspector/assets/example-share.png';

export const EXAMPLE = {
  pageUrl: 'https://ledgerline.example/blog/faster-ci-builds',
  html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>How we cut CI build times from 18 to 7 minutes &middot; Ledgerline Engineering</title>
  <meta name="description" content="Remote caching, test sharding, and one surprising lockfile fix took our median CI run from 18 minutes to 7.">
  <link rel="canonical" href="https://ledgerline.example/blog/faster-ci-builds">

  <!-- Open Graph -->
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Ledgerline Engineering">
  <meta property="og:title" content="How we cut CI build times from 18 to 7 minutes">
  <meta property="og:description" content="Remote caching, test sharding, and one surprising lockfile fix took our median CI run from 18 minutes to 7.">
  <meta property="og:url" content="https://ledgerline.example/blog/faster-ci-builds">
  <meta property="og:image" content="${EXAMPLE_IMAGE}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Article title on a dark blue grid background">
  <meta property="article:published_time" content="2026-11-18T09:00:00Z">

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@ledgerline_eng">
  <meta name="twitter:title" content="How we cut CI build times from 18 to 7 minutes">

  <link rel="icon" href="/favicon.ico">
  <link rel="preconnect" href="https://fonts.ledgerline.example">
  <link rel="stylesheet" href="https://cdn.ledgerline.example/css/site.4f2a1c.css">
  <script async src="https://analytics.ledgerline.example/tag.js"></script>
  <style>
    .hero { background-image: url("https://cdn.ledgerline.example/img/hero-bg.jpg"); }
  </style>
</head>
<body>
  <header class="hero">
    <img src="https://cdn.ledgerline.example/img/logo.svg" alt="Ledgerline" width="120" height="32">
  </header>
  <main>
    <article>
      <h1>How we cut CI build times from 18 to 7 minutes</h1>
      <img src="/img/ci-chart.png" srcset="/img/ci-chart@2x.png 2x" alt="Median build time by week">
      <p>Our monorepo had grown to 140 packages, and every pull request paid for it…</p>
      <iframe src="https://video.ledgerline.example/embed/ci-talk" title="Conference talk" loading="lazy"></iframe>
    </article>
  </main>
  <script src="/js/app.8e1d.js" defer></script>
</body>
</html>
`,
};

export const PROBLEM_EXAMPLE = {
  pageUrl: '',
  html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Pricing — Ledgerline</title>
  <link rel="canonical" href="https://ledgerline.example/pricing/">

  <!-- Added by the CMS theme -->
  <meta property="og:title" content="Ledgerline | Home">
  <meta property="og:url" content="https://ledgerline.example/pricing?utm_source=newsletter">
  <meta property="og:image" content="/images/share/pricing.png">
  <meta property="og:description" content="">

  <!-- Added later by the pricing page template -->
  <meta property="og:title" content="Plans and pricing for every team size">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Ledgerline pricing">

  <link rel="stylesheet" href="https://cdn.ledgerline.example/css/site.css">
  <script src="https://cdn.ledgerline.example/js/widgets.js"></script>
</head>
<body>
  <img src="https://cdn.ledgerline.example/img/pricing-hero.jpg" alt="">
  <h1>Plans and pricing</h1>
</body>
</html>
`,
};
