import fs from "fs";
import path from "path";
import { Parser } from "json2csv";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function goto(page, action) {
  console.log(`🌍 Navigating to: ${action.url}`);
  await page.goto(action.url, { waitUntil: "networkidle2" });
}

export async function wait(page, action) {
  const ms = parseDuration(action.duration);
  console.log(`⏳ Waiting for ${ms}ms`);
  await new Promise(resolve => setTimeout(resolve, ms));
}

function parseDuration(d) {
  if (typeof d === "number") return d;
  const match = /^(\d+)(s|ms)?$/.exec(d);
  if (!match) return 0;
  const [, num, unit] = match;
  return unit === "s" ? parseInt(num) * 1000 : parseInt(num);
}


export async function click(page, action) {
  console.log("🖱️ Clicking element...");
  try {
    if (action.get_by === "role") {
      await page.getByRole(action.role, {
        name: action.name,
        exact: action.exact || false
      }).click();
    } else if (action.get_by === "text") {
      const [el] = await page.$x(`//*[contains(text(), "${action.text}")]`);
      if (el) await el.click();
    } else if (action.get_by === "xpath") {
      const [el] = await page.$x(action.selector);
      if (el) await el.click();
    } else if (action.get_by === "selector") {
      await page.click(action.selector);
    } else {
      console.warn("⚠️ Unknown get_by for click:", action.get_by);
    }
  } catch (err) {
    console.error("❌ Click failed:", err.message);
  }
}

export async function fill(page, action) {
  console.log(`⌨️ Filling input: ${action.value}`);
  try {
    if (action.get_by === "placeholder") {
      await page.type(`input[placeholder="${action.placeholder}"]`, action.value, { delay: 50 });
    } else if (action.get_by === "role") {
      const el = await page.getByRole(action.role, { name: action.name });
      await el.fill(action.value);
    } else if (action.get_by === "selector") {
      await page.type(action.selector, action.value, { delay: 50 });
    } else {
      console.warn("⚠️ Unknown get_by for fill:", action.get_by);
    }
  } catch (err) {
    console.error("❌ Fill failed:", err.message);
  }
}

export async function scrollToEnd(page) {
  console.log("📜 Starting infinite scroll until all data is loaded...");

  await page.evaluate(async () => {
    const distance = 1000; // pixels per scroll step
    const delay = 300;     // wait time for new content to load
    let previousHeight = 0;
    let sameHeightCount = 0;

    while (true) {
      window.scrollBy(0, distance);
      await new Promise(resolve => setTimeout(resolve, delay));

      const currentHeight = document.body.scrollHeight;

      // If the height hasn't changed, increment counter
      if (currentHeight === previousHeight) {
        sameHeightCount++;
      } else {
        sameHeightCount = 0; // reset if new content loaded
      }

      // Stop scrolling if height hasn't changed for a few iterations
      if (sameHeightCount >= 5) break;

      previousHeight = currentHeight;
    }
  });

  console.log("✅ Finished scrolling: all data loaded!");
}

export async function scrapeCompanyUrls(page, step) {
  console.log("🔍 Scraping all company URLs...");

  const companyUrls = await page.evaluate(() => {
    const container = document.querySelector('._section_i9oky_163._results_i9oky_343');
    if (!container) return [];

    const links = Array.from(container.querySelectorAll('a._company_i9oky_355'));
    const hrefs = links.map(link => link.href);

    // Remove duplicates
    return Array.from(new Set(hrefs));
  });

  console.log(`✅ Found ${companyUrls.length} unique company URLs`);
  console.log(companyUrls[0])

  // Store in page context so it can be accessed later if needed
  await page.evaluate((urls) => { window.__companyUrls = urls; }, companyUrls);

  // Also return the array for node-side usage
  return companyUrls;
}

export async function scrapeCompanyDetails_latest(page, step) {
  console.log("🔍 Scraping company details for each URL...");

  const companyUrls = (global.companyUrls || []).slice(0, 2); // limit first 2 for testing
  const companyData = [];
  const delayMs = 1000; // 1 second delay before scraping each page
  const baseUrl = "https://www.ycombinator.com"; // for job URLs

  let count = 0;
  for (const url of companyUrls) {
    count++;
    console.log(`🔹 Processing company ${count}: ${url}`);
    try {
      await page.goto(url, { waitUntil: "networkidle2", timeout: 0 });

      console.log(`⏳ Waiting ${delayMs / 1000}s before scraping...`);
      await new Promise(r => setTimeout(r, delayMs));

      const data = await page.evaluate((baseUrl, count) => {
        const nameEl = document.querySelector('h1.text-2xl.font-bold');
        const companyName = nameEl ? nameEl.textContent.trim() : `TestCompany-${Date.now()}-${count}`;

        // Company website (first link)
        const urlEl = document.querySelector('div.flex.flex-wrap.items-center.gap-3.pt-2 a');
        const companyWebsite = urlEl ? urlEl.href : null;

        // LinkedIn URL only
        const linkedInEl = Array.from(document.querySelectorAll('div.flex.flex-wrap.items-center.gap-3.pt-2 a'))
          .find(a => a.href.includes("linkedin.com"));
        const linkedInUrl = linkedInEl ? linkedInEl.href.trim() : null;

        // Jobs
        const jobElements = Array.from(document.querySelectorAll(
          'div.flex.w-full.flex-col.justify-between.divide-y > div.flex.w-full.flex-row.items-start.justify-between.py-4'
        ));
        const jobs = jobElements.map(jobEl => {
          const jobLink = jobEl.querySelector('div.ycdc-with-link-color a');
          if (!jobLink) return null;

          const jobUrl = jobLink.href.startsWith("http") ? jobLink.href : baseUrl + jobLink.getAttribute('href');
          const jobTitle = jobLink.textContent.trim();

          const detailsEls = jobEl.querySelectorAll('div.justify-left > div');
          const location = detailsEls[0] ? detailsEls[0].textContent.trim() : "";
          const salary = detailsEls[1] ? detailsEls[1].textContent.trim() : "";
          const experience = detailsEls[2] ? detailsEls[2].textContent.trim() : "";

          return { title: jobTitle, url: jobUrl, location, salary, experience };
        }).filter(Boolean);

        return { companyName, companyWebsite, linkedInUrl, jobs };
      }, baseUrl, count);

      data.pageUrl = url;
      companyData.push(data);

      console.log(`✅ Scraped company: ${data.companyName}, Website: ${data.companyWebsite}, Jobs: ${data.jobs.length}`);
    } catch (err) {
      console.error(`❌ Failed to scrape ${url}:`, err.message);
    }
  }

  // Store globally
  global.companyDetails = companyData;

  // Save CSV if there’s data
  if (companyData.length > 0) {
    const maxJobs = Math.max(...companyData.map(c => c.jobs.length));

    const baseFields = ["companyName", "companyWebsite", "linkedInUrl", "pageUrl"];
    const jobFields = [];
    for (let i = 1; i <= maxJobs; i++) {
      jobFields.push(`job-${i}-title`);
      jobFields.push(`job-${i}-url`);
      jobFields.push(`job-${i}-location`);
      jobFields.push(`job-${i}-salary`);
      jobFields.push(`job-${i}-experience`);
    }
    const fields = [...baseFields, ...jobFields];

    const rows = companyData.map(company => {
      const row = {
        companyName: company.companyName,
        companyWebsite: company.companyWebsite,
        linkedInUrl: company.linkedInUrl,
        pageUrl: company.pageUrl
      };
      company.jobs.forEach((job, idx) => {
        const n = idx + 1;
        row[`job-${n}-title`] = job.title || "";
        row[`job-${n}-url`] = job.url || "";
        row[`job-${n}-location`] = job.location || "";
        row[`job-${n}-salary`] = job.salary || "";
        row[`job-${n}-experience`] = job.experience || "";
      });
      return row;
    });

    const parser = new Parser({ fields });
    const csv = parser.parse(rows);

    // Create files folder outside crawler if not exists
    const filesFolder = path.resolve(__dirname, "../files");
    if (!fs.existsSync(filesFolder)) fs.mkdirSync(filesFolder);

    // Auto-generate filename with timestamp
    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, "-");
    const filePath = path.join(filesFolder, `ycombinator_companies_${timestamp}.csv`);

    fs.writeFileSync(filePath, csv, "utf-8");
    console.log(`✅ CSV saved to: ${filePath}`);
  }

  return companyData;
}

export async function scrapeCompanyDetails(page, step) {
  console.log("🔍 Scraping company details for each URL...");

  const companyUrls = global.companyUrls || [];
  const companyData = [];
  const delayMs = 1000; // 1 second delay before scraping each page
  const baseUrl = "https://www.ycombinator.com"; // Domain prefix for jobs

  // // Limit first 2 for testing
  // companyUrls = companyUrls.slice(0, 2);

  let count = 0;
  for (const url of companyUrls) {
    count++;
    console.log("🔹 Processing company", count);
    try {
      console.log(`➡️ Visiting ${url}`);
      await page.goto(url, { waitUntil: "networkidle2", timeout: 0 });

      console.log(`⏳ Waiting ${delayMs / 1000}s before scraping details...`);
      await new Promise(r => setTimeout(r, delayMs));

      const data = await page.evaluate((baseUrl, count) => {
        // Company name and website
        const nameEl = document.querySelector('h1.text-2xl.font-bold');
        const companyName = nameEl
          ? nameEl.textContent.trim()
          : `TestCompany-${Date.now()}-${count}`;

        const urlEl = document.querySelector('div.group a div.inline-block');
        const companyWebsite = urlEl ? urlEl.textContent.trim() : null;

        // LinkedIn URL only
        const linkedInEl = Array.from(document.querySelectorAll('div.flex.flex-wrap.items-center.gap-3.pt-2 a'))
          .find(a => a.href.includes("linkedin.com"));
        const linkedInUrl = linkedInEl ? linkedInEl.href.trim() : null;

        // Jobs
        const jobElements = Array.from(document.querySelectorAll(
          'div.flex.w-full.flex-col.justify-between.divide-y > div.flex.w-full.flex-row.items-start.justify-between.py-4'
        ));
        const jobs = jobElements.map(jobEl => {
          const jobLink = jobEl.querySelector('div.ycdc-with-link-color a');
          if (!jobLink) return null;

          const jobUrl = jobLink.href.startsWith("http") ? jobLink.href : baseUrl + jobLink.getAttribute('href');
          const jobTitle = jobLink.textContent.trim();

          const detailsEls = jobEl.querySelectorAll('div.justify-left > div');
          const location = detailsEls[0] ? detailsEls[0].textContent.trim() : null;
          const salary = detailsEls[1] ? detailsEls[1].textContent.trim() : null;
          const experience = detailsEls[2] ? detailsEls[2].textContent.trim() : null;

          return { title: jobTitle, url: jobUrl, location, salary, experience };
        }).filter(Boolean);

        return { companyName, companyWebsite, linkedInUrl, jobs };
      }, baseUrl, count);

      data.pageUrl = url; // keep company page URL as-is
      companyData.push(data);

      console.log(`✅ Scraped: ${data.companyName} - ${data.companyWebsite}`);
      console.log("🔗 LinkedIn:", data.linkedInUrl);
      console.log(`📝 Jobs found: ${data.jobs.length}`);
    } catch (err) {
      console.error(`❌ Failed to scrape ${url}:`, err.message);
    }
  }

  global.companyDetails = companyData;

  // ----------------------------
  // Save to CSV automatically
  // ----------------------------
  if (companyData.length > 0) {
    const csvFields = ["companyName", "companyWebsite", "linkedInUrl", "pageUrl", "jobs"];
    const dataToSave = companyData.map(item => ({
      ...item,
      jobs: JSON.stringify(item.jobs) // store jobs as JSON string
    }));

    const parser = new Parser({ fields: csvFields });
    const csv = parser.parse(dataToSave);

    // Save inside ../files folder with auto timestamp
    const filesFolder = path.resolve(__dirname, "../files");
    if (!fs.existsSync(filesFolder)) fs.mkdirSync(filesFolder);

    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, "-");
    const filePath = path.join(filesFolder, `ycombinator_companies_${timestamp}.csv`);

    fs.writeFileSync(filePath, csv, "utf-8");
    console.log(`✅ All company data saved to CSV: ${filePath}`);
  }

  console.log(`✅ Scraped details for ${companyData.length} companies`);
  return companyData;
}

export async function scrapeCompanyDetails_v3(page, step) {
  console.log("🔍 Scraping company details for each URL...");

  const companyUrls = global.companyUrls || [];
  const companyData = [];
  const delayMs = 1000; // 1 second delay before scraping each page
  const baseUrl = "https://www.ycombinator.com"; // Domain prefix for jobs

  let count = 0;
  for (const url of companyUrls) {
    count = count + 1;
    console.log("on site ", count);
    try {
      console.log(`➡️ Visiting ${url}`);
      await page.goto(url, { waitUntil: "networkidle2", timeout: 0 });

      console.log(`⏳ Waiting ${delayMs / 1000}s before scraping details...`);
      await new Promise(r => setTimeout(r, delayMs));

      const data = await page.evaluate((baseUrl) => {
        // Company name and website
        const nameEl = document.querySelector('h1.text-2xl.font-bold');
        const urlEl = document.querySelector('div.group a div.inline-block');

        const companyName = nameEl ? nameEl.textContent.trim() : null;
        const companyWebsite = urlEl ? urlEl.textContent.trim() : null;

        // Social links - only LinkedIn
        const linkedInEl = Array.from(document.querySelectorAll('div.flex.flex-wrap.items-center.gap-3.pt-2 a'))
          .find(a => a.href.includes("linkedin.com"));
        const linkedInUrl = linkedInEl ? linkedInEl.href.trim() : null;

        // Jobs
        const jobElements = Array.from(document.querySelectorAll(
          'div.flex.w-full.flex-col.justify-between.divide-y > div.flex.w-full.flex-row.items-start.justify-between.py-4'
        ));

        const jobs = jobElements.map(jobEl => {
          const jobLink = jobEl.querySelector('div.ycdc-with-link-color a');
          if (!jobLink) return null;

          const jobUrl = jobLink.href.startsWith("http") ? jobLink.href : baseUrl + jobLink.getAttribute('href');
          const jobTitle = jobLink.textContent.trim();

          const detailsEls = jobEl.querySelectorAll('div.justify-left > div');
          const location = detailsEls[0] ? detailsEls[0].textContent.trim() : null;
          const salary = detailsEls[1] ? detailsEls[1].textContent.trim() : null;
          const experience = detailsEls[2] ? detailsEls[2].textContent.trim() : null;

          return { title: jobTitle, url: jobUrl, location, salary, experience };
        }).filter(Boolean);

        return { companyName, companyWebsite, linkedInUrl, jobs };
      }, baseUrl);

      console.log(`✅ Scraped: ${data.companyName} - ${data.companyWebsite}`);
      console.log("🔗 LinkedIn:", data.linkedInUrl);
      console.log(`📝 Jobs found: ${data.jobs.length}`);
      console.log("data", data)
      data.pageUrl = url; // keep company page URL as-is
      companyData.push(data);

    } catch (err) {
      console.error(`❌ Failed to scrape ${url}:`, err.message);
    }
  }

  console.log(`✅ Scraped details for ${companyData.length} companies`);
  global.companyDetails = companyData;
  return companyData;
}


export async function scrapeCompanyDetails_v2(page, step) {
  console.log("🔍 Scraping company details for each URL...");

  const companyUrls = global.companyUrls || [];
  const companyData = [];
  const delayMs = 1000; // 1 second delay before scraping each page
  const baseUrl = "https://www.ycombinator.com"; // Domain prefix for jobs

  let count = 0;
  for (const url of companyUrls) {
    count = count + 1;
    console.log("on site ", count);
    try {
      console.log(`➡️ Visiting ${url}`);
      await page.goto(url, { waitUntil: "networkidle2", timeout: 0 });

      console.log(`⏳ Waiting ${delayMs / 1000}s before scraping details...`);
      await new Promise(r => setTimeout(r, delayMs));

      const data = await page.evaluate((baseUrl) => {
        // Company name and website
        const nameEl = document.querySelector('h1.text-2xl.font-bold');
        const urlEl = document.querySelector('div.group a div.inline-block');

        const companyName = nameEl ? nameEl.textContent.trim() : null;
        const companyWebsite = urlEl ? urlEl.textContent.trim() : null;

        // Jobs
        const jobElements = Array.from(document.querySelectorAll(
          'div.flex.w-full.flex-col.justify-between.divide-y > div.flex.w-full.flex-row.items-start.justify-between.py-4'
        ));

        const jobs = jobElements.map(jobEl => {
          const jobLink = jobEl.querySelector('div.ycdc-with-link-color a');
          if (!jobLink) return null;

          // Prefix YCombinator domain if link is relative
          const jobUrl = jobLink.href.startsWith("http") ? jobLink.href : baseUrl + jobLink.getAttribute('href');
          const jobTitle = jobLink.textContent.trim();

          // Additional job details: location, salary, experience
          const detailsEls = jobEl.querySelectorAll('div.justify-left > div');
          const location = detailsEls[0] ? detailsEls[0].textContent.trim() : null;
          const salary = detailsEls[1] ? detailsEls[1].textContent.trim() : null;
          const experience = detailsEls[2] ? detailsEls[2].textContent.trim() : null;

          return { title: jobTitle, url: jobUrl, location, salary, experience };
        }).filter(Boolean);

        return { companyName, companyWebsite, jobs };
      }, baseUrl);

      console.log(`✅ Scraped: ${data.companyName} - ${data.companyWebsite}`);
      console.log("scraped---->data", data);
      console.log(`📝 Jobs found: ${data.jobs.length}`);
      data.pageUrl = url; // keep company page URL as-is
      companyData.push(data);

    } catch (err) {
      console.error(`❌ Failed to scrape ${url}:`, err.message);
    }
  }

  console.log(`✅ Scraped details for ${companyData.length} companies`);
  global.companyDetails = companyData;
  return companyData;
}

export async function scrapeCompanyDetails_v1(page, step) {
  console.log("🔍 Scraping company details for each URL...");

  // Get previously scraped URLs stored in page or global variable
  const companyUrls = global.companyUrls || (await page.evaluate(() => window.__companyUrls)) || [];

  const companyData = [];
  let count = 0
  for (const url of companyUrls) {
    count = count + 1
    console.log(`on site ${count}`)
    try {
      console.log(`➡️ Visiting ${url}`);
      await page.goto(url, { waitUntil: "networkidle2", timeout: 0 });

      console.log("⏳ Waiting 1 second before scraping details...");
      await new Promise(r => setTimeout(r, 1000));

      const data = await page.evaluate(() => {
        const nameEl = document.querySelector('h1.text-2xl.font-bold');
        const urlEl = document.querySelector('div.group a div.inline-block');

        return {
          companyName: nameEl ? nameEl.textContent.trim() : null,
          companyWebsite: urlEl ? urlEl.textContent.trim() : null
        };
      });

      console.log(`✅ Scraped: ${data.companyName} - ${data.companyWebsite}`);
      console.log("scraped-details--->", data)

      if (data.companyName && data.companyWebsite) {
        companyData.push({ ...data, pageUrl: url });
      }
    } catch (err) {
      console.error(`❌ Failed to scrape ${url}:`, err.message);
    }
  }


  console.log(`✅ Scraped details for ${companyData.length} companies`);

  // Store globally for later use or export
  global.companyDetails = companyData;

  return companyData;
}
