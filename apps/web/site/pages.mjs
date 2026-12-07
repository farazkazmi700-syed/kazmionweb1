import { readFileSync } from 'node:fs'
import { evaluateSync } from '@mdx-js/mdx'
import { planNames, plans } from '@sellerscope/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as runtime from 'react/jsx-runtime'

const research = [
  [
    '/etsy-keyword-research',
    'Keyword research',
    'Explore keyword ideas and compare demand and competition signals.',
    '/app/keywords',
  ],
  [
    '/etsy-product-research',
    'Product research',
    'Compare Etsy listing samples by price, format, tags, and shop.',
    '/app/products',
  ],
  [
    '/etsy-listing-optimizer',
    'Listing optimizer',
    'Score a listing, draft improvements, and copy the changes you choose.',
    '/app/optimizer',
  ],
  [
    '/etsy-competitor-analysis',
    'Competitor analysis',
    'Follow listings, shops, and keywords for daily changes.',
    '/app/watch',
  ],
  [
    '/etsy-profit-calculator',
    'Profit calculator',
    'Estimate what a sale leaves after fees, ads, shipping, and product costs.',
    null,
  ],
  [
    '/sku-generator',
    'SKU generator',
    'Create a consistent inventory code from a product and variant.',
    null,
  ],
]

export const link = (path, label, className = '') =>
  `<a href="${path}"${className ? ` class="${className}"` : ''}>${label}</a>`
const cards = (items, heading = 'h2') =>
  `<div class="cards">${items.map(([path, title, detail]) => `<article class="card"><${heading}>${link(path, title)}</${heading}><p>${detail}</p></article>`).join('')}</div>`
const appLink = (path, label) => link(path, label, 'button primary')
const faq = (items) =>
  `<div class="questions">${items.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div>`

const inventoryGuideTitle = 'Choose inventory SKUs for Etsy variants'
const inventoryGuideDescription =
  'Build consistent product and variant codes for items you stock separately.'
const inventoryGuide = evaluateSync(
  readFileSync(new URL('./guides/inventory-skus.mdx', import.meta.url), 'utf8'),
  runtime,
).default

const mockWorkspace = `<section class="sample" aria-label="Illustrative keyword research example">
 <div class="sample-bar"><span class="sample-name">Keyword Finder</span><span class="sample-note">Illustrative data</span></div>
 <div class="sample-search">handmade ceramic mug</div>
 <table><thead><tr><th scope="col">Keyword</th><th scope="col">Demand</th><th scope="col">Competition</th></tr></thead>
 <tbody><tr><th scope="row">ceramic mug</th><td>74</td><td>High</td></tr>
 <tr><th scope="row">pottery coffee cup</th><td>58</td><td>Medium</td></tr>
 <tr><th scope="row">handmade tea mug</th><td>46</td><td>Medium</td></tr></tbody></table>
 <div class="sample-bottom">Example scores out of 100</div>
 </section>`

const calculator = `<form id="profit-calculator" class="tool-form card">
  <label>Sale revenue<input name="revenue" inputmode="decimal" required pattern="[0-9]+(\\.[0-9]{1,2})?" maxlength="10" placeholder="35.00"></label>
  <label>Marketplace fees<input name="fees" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" maxlength="10" placeholder="0.00"></label>
  <label>Ad cost<input name="ads" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" maxlength="10" placeholder="0.00"></label>
  <label>Shipping cost<input name="shipping" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" maxlength="10" placeholder="0.00"></label>
  <label>Product cost<input name="cost" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" maxlength="10" placeholder="0.00"></label>
  <label>Currency<select name="currency"><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>PKR</option></select></label>
  <button class="button primary" type="submit">Calculate profit</button>
  <output id="profit-result" aria-live="polite"></output>
 </form>`
const skuGenerator = `<form id="sku-generator" class="tool-form card">
  <label>Product code<input name="product" maxlength="30" required placeholder="CERAMIC-MUG"></label>
  <label>Variant code<input name="variant" maxlength="15" placeholder="BLUE"></label>
  <label>Shop prefix<input name="prefix" maxlength="10" placeholder="JUNIPER"></label>
  <button class="button primary" type="submit">Generate SKU</button>
  <output id="sku-result" aria-live="polite"></output>
  <button class="button" data-copy-sku type="button" disabled>Copy SKU</button>
 </form>`

const legal = [
  [
    '/privacy',
    'Privacy policy',
    'Learn which information Kazlytics uses for account access, marketplace research, and support.',
  ],
  [
    '/terms',
    'Terms of use',
    'Review the proposed terms for access to Kazlytics and its research tools.',
  ],
  [
    '/cookies',
    'Cookie policy',
    'Review storage used for sign-in, preferences, and optional analytics.',
  ],
  [
    '/data-deletion',
    'Data deletion',
    'Find out how to remove connected shop data or request account deletion.',
  ],
]

const article = (title, description, sections) => ({
  title,
  description,
  body: `<div class="prose">${sections.map(([heading, text]) => `<section><h2>${heading}</h2><p>${text}</p></section>`).join('')}</div>`,
})

const researchDetails = [
  [
    [
      'Find a term worth exploring',
      'Search by phrase, marketplace locale, or category. Save promising terms for another session. Growth and Pro accounts can export supported searches.',
    ],
    [
      'Read estimates in context',
      'Demand and competition summarize public marketplace signals and samples. Some metrics, including uncalibrated live search volume, can be unavailable.',
    ],
  ],
  [
    [
      'Compare selected listings',
      'Filter listings by category, price, and format, then compare up to four results. Save research to a private product list.',
    ],
    [
      'Inspect what Etsy makes available',
      'Available signals include tags, prices, and listing history. Individual live sales totals are unavailable. Demo accounts use synthetic examples.',
    ],
  ],
  [
    [
      'Start with a listing',
      'Select an item from a connected shop or paste a supported Etsy listing URL or ID. Review title, tag, description, and image scores.',
    ],
    [
      'Keep control of your copy',
      'Preview your draft and copy the wording you choose. Title rewrites use weekly credits. The workspace leaves your Etsy listing unchanged.',
    ],
  ],
  [
    [
      'Follow a target',
      'Watch a listing, shop, or keyword from the research workspace. The first observation is the baseline for future changes.',
    ],
    [
      'Choose your alerts',
      'Configure in-app alerts and optional email digests per item. History varies by plan. Growth and Pro accounts get trend charts.',
    ],
  ],
]

const legalCopy = [
  [
    [
      'Information and purposes',
      'The app stores account identifiers and password hashes, sessions, connected shop records, saved research, and watch settings. Authorized Etsy data supports shop connection and research. A support request sends your message and reply address to the configured support mailbox. Do not include credentials in a message.',
    ],
    [
      'Service providers and retention',
      'Etsy and optional Google sign-in handle authorized connections. The configured SMTP provider handles account and support email. Configured OpenAI title generation receives a title and focus phrase. Optional Google Analytics only loads with consent. Exact retention periods, international transfers, legal bases, and rights procedures require operator review before publication.',
    ],
  ],
  [
    [
      'Use of the service',
      'Use authorized accounts and protect your credentials. Respect Etsy permissions and applicable policies. Research estimates and calculator results are for planning and depend on the inputs and observations available.',
    ],
    [
      'Commercial and legal terms',
      'Where paid plans are enabled, Stripe handles checkout and subscription management. The operating entity, governing law, subscription and refund terms, intellectual property, liability, termination, and dispute procedures require legal approval before launch.',
    ],
  ],
  [
    [
      'Necessary storage',
      'A short-lived browser session and a refresh cookie support authenticated access. Local browser storage records your cookie choices and theme. The website works when you reject optional analytics.',
    ],
    [
      'Optional categories',
      'Optional analytics can be enabled through Cookie settings. The site installs no marketing scripts. Use the same settings to withdraw consent.',
    ],
  ],
  [
    [
      'Connected shop records',
      'In the workspace, use Connected shops to disconnect a shop. Select the option to remove stored shop data if you also want its local shop records removed.',
    ],
    [
      'Full account deletion',
      'Sign in and open Account settings to export or delete your workspace data. Close active Stripe subscriptions first. Use support for help accessing the account or requesting deletion from a connected provider.',
    ],
  ],
]

export const pages = new Map([
  [
    '/',
    {
      title: 'Etsy SEO, Keyword Research & Seller Analytics',
      description:
        'Discover Etsy keywords, compare products, optimize your listings, and estimate profit with Kazlytics.',
      home: true,
      body: `<section class="hero"><div class="hero-copy"><p class="eyebrow">Etsy seller intelligence</p>
        <h1>Research. Rank.<br><em>Profit.</em></h1>
        <p>Find keywords worth exploring, compare Etsy listings, and see the costs behind each sale.</p>
        <div class="actions">${link('/signup', 'Create an account', 'button primary')}${link('/features', 'Explore research tools', 'button outline')}</div>
      </div>${mockWorkspace}</section>
      <section class="home-features"><h2>From a search idea to a listing decision</h2>${cards(research, 'h3')}</section>
      <section class="home-faq"><h2>Common questions</h2>${faq([
        [
          'Does Kazlytics publish my listing changes?',
          'No. The optimizer prepares a draft you can review and copy into Etsy.',
        ],
        [
          'Where does the data come from?',
          'Live research uses authorized Etsy API observations. Example data is marked as illustrative or demo, and derived results are labeled as estimates.',
        ],
        [
          'Can I calculate profit without an account?',
          `Yes. Open the ${link('/etsy-profit-calculator', 'profit calculator')} and enter the amounts for one sale.`,
        ],
      ])}</section>`,
    },
  ],
  [
    '/features',
    {
      title: 'Research tools for Etsy sellers',
      description:
        'Explore keyword and product research, listing optimization, competitor tracking, and profit estimation.',
      body: cards(research),
    },
  ],
  ...research
    .slice(0, 4)
    .map(([path, title, description, destination], index) => [
      path,
      {
        ...article(
          'Etsy ' + title.toLowerCase(),
          description,
          researchDetails[index],
        ),
        action: appLink(destination, 'Open ' + title.toLowerCase()),
      },
    ]),
  [
    '/etsy-profit-calculator',
    {
      title: 'Etsy profit calculator',
      action: appLink('/app/profit', 'Open shop profit reports'),
      description:
        'Estimate your profit and margin for one Etsy sale using your fees, advertising, shipping, and production costs.',
      body:
        calculator +
        '<p class="fine-print">Profit equals revenue minus fees, ads, shipping, and product cost. Enter your actual costs in one currency. This estimate excludes any expense you leave blank.</p>',
    },
  ],
  [
    '/sku-generator',
    {
      title: 'Free SKU generator',
      description:
        'Turn a product code, variant and optional shop prefix into a consistent inventory identifier.',
      body: skuGenerator,
    },
  ],
  [
    '/pricing',
    {
      title: 'Plan features',
      description:
        'Compare research access, watch history, and weekly AI credits across Kazlytics plans.',
      body: `<section id="public-pricing">
        <fieldset><legend>Billing interval</legend><label><input type="radio" name="public-interval" value="month" checked> Monthly</label>
        <label><input type="radio" name="public-interval" value="year"> Yearly</label></fieldset>
        <p data-pricing-status role="status"></p>
        <div class="cards plans">${planNames
          .map((key) => {
            const plan = plans[key]
            return `<article class="card"><h2>${plan.name}</h2><p data-price="${key}">${key === 'FREE' ? 'Free' : 'Price available in billing'}</p>
          <dl><dt>Connected shops</dt><dd>${plan.shopLimit ?? 'Unlimited'}</dd>
          <dt>Watch history</dt><dd>${plan.watchHistoryDays} days</dd>
          <dt>Weekly AI credits</dt><dd>${plan.aiCreditsPerWeek}</dd>
          <dt>CSV exports</dt><dd>${plan.exportCsv ? 'Included' : 'Unavailable'}</dd></dl>
          ${link(key === 'FREE' ? '/signup' : '/app/billing', key === 'FREE' ? 'Create a Free account' : 'Open billing')}</article>`
          })
          .join('')}</div></section>`,
      action: appLink('/signup', 'Create a Free account'),
    },
  ],
  [
    '/about',
    article(
      'About Kazlytics',
      'Kazlytics is a Kazmion workspace for Etsy seller research and listing decisions.',
      [
        [
          'Research with visible evidence',
          'Kazlytics gathers available public marketplace observations into searchable tools. Sampled and estimated metrics are labeled so sellers can decide what to investigate next.',
        ],
        [
          'Built by Kazmion',
          'Etsy is the first supported marketplace. Kazlytics is an independent service and is not affiliated with Etsy.',
        ],
      ],
    ),
  ],
  [
    '/tools',
    {
      title: 'Seller tools',
      description:
        'Use the profit calculator or open Etsy research tools in the Kazlytics workspace.',
      body: cards([...research.slice(4), ...research.slice(0, 4)]),
    },
  ],
  [
    '/blog',
    {
      title: 'Seller guides',
      description:
        'Read practical guides for evaluating keyword signals and Etsy listing costs.',
      body: cards([
        [
          '/blog/etsy-keyword-signals',
          'How to evaluate Etsy keyword signals',
          'Compare demand, competition, and listing fit before reworking your tags.',
        ],
        [
          '/blog/etsy-listing-costs',
          'Calculate the costs behind an Etsy order',
          'Track fees, ads, shipping, and product cost for each sale.',
        ],
        [
          '/blog/inventory-skus',
          inventoryGuideTitle,
          inventoryGuideDescription,
        ],
      ]),
    },
  ],
  [
    '/blog/inventory-skus',
    {
      title: inventoryGuideTitle,
      description: inventoryGuideDescription,
      body: `<article class="article">${renderToStaticMarkup(createElement(inventoryGuide))}</article>`,
    },
  ],
  [
    '/blog/etsy-keyword-signals',
    article(
      'How to evaluate Etsy keyword signals',
      'Learn how to interpret demand and competition estimates before changing your Etsy listing.',
      [
        [
          'Start with a specific buyer phrase',
          'Write down what a buyer might actually type, such as “handmade ceramic mug”. Compare close variations with the same category and locale.',
        ],
        [
          'Check the listings behind the score',
          `If a phrase looks promising, read a handful of listings in the sample and verify the intended product, price range, and materials. Use ${link('/etsy-keyword-research', 'Keyword Research')} to explore relevant variants.`,
        ],
      ],
    ),
  ],
  [
    '/blog/etsy-listing-costs',
    article(
      'Calculate the costs behind an Etsy order',
      'Separate revenue from Etsy fees, shipping, ads, and production costs.',
      [
        [
          'Start with order revenue',
          'Use your order amounts in a single currency. Account for discounts and refunds before comparing the result with what you spent.',
        ],
        [
          'Use your own costs',
          `Include marketplace fees, advertising, shipping, and what it cost to make or fulfill the item. The ${link('/etsy-profit-calculator', 'profit calculator')} lets you estimate what remains.`,
        ],
      ],
    ),
  ],
  [
    '/help',
    {
      title: 'Kazlytics help',
      description:
        'Get help with connecting Etsy, understanding estimates, and using the demo workspace.',
      body: faq([
        [
          'How do I connect a shop?',
          `Sign in and open ${link('/app/shops', 'Connected shops')}. Use Etsy authorization when enabled or choose the demo shop in local development.`,
        ],
        [
          'Why are some metrics missing?',
          'Research tools only show observations or estimates backed by the available data. Some live fields are unavailable.',
        ],
        [
          'How do I close my account?',
          `See the process on the ${link('/data-deletion', 'data deletion')} page.`,
        ],
        [
          'Where can I get more help?',
          `Use the ${link('/contact', 'support form')} when support is configured.`,
        ],
      ]),
    },
  ],
  [
    '/contact',
    {
      title: 'Contact Kazlytics',
      description:
        'Get in touch with Kazlytics support about an account, feature, or privacy request.',
      contact: true,
    },
  ],
  [
    '/legal',
    {
      title: 'Terms and privacy',
      description:
        'Find the Kazlytics privacy, terms, cookie and data deletion pages.',
      body: cards(legal),
      noindex: true,
    },
  ],
  ...legal.map(([path, title, description], index) => [
    path,
    {
      ...article(title, description, legalCopy[index]),
      noindex: true,
      legal: true,
    },
  ]),
])

export const errors = new Map([
  [403, ['Access denied', 'Your account does not have access to this page.']],
  [
    404,
    [
      'Page not found',
      'This address may have moved. Use the site links to find what you need.',
    ],
  ],
  [500, ['Something went wrong', 'Try again in a moment.']],
  [
    503,
    [
      'Service unavailable',
      'The service is temporarily unavailable. Try again shortly.',
    ],
  ],
])
