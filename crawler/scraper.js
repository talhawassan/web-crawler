import fs from "fs";
import path from "path";
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
puppeteer.use(StealthPlugin());
import { fill, click, wait, scrollToEnd, goto, scrapeCompanyUrls, scrapeCompanyDetails } from "../helper_functions/puppeteer_crawler.js";

const ACTIONS = { goto, wait, click, fill, "scroll-to-end": scrollToEnd, "scrape-company-urls": scrapeCompanyUrls, "scrape-company-details": scrapeCompanyDetails, };

const runScraper = async () => {
  const configPath = path.resolve("../configuration.json");
  const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));

  const browser = await puppeteer.launch({
    headless: true,
    defaultViewport: null,
    args: ["--start-maximized"],
  });

  const [page] = await browser.pages();
  console.log("🚀 Starting actions...");

  for (const step of config.instructions) {
    const actionFn = ACTIONS[step.action];
    if (!actionFn) continue;

    let result;

    // Pass previously scraped URLs if the action is scraping company details
    if (step.action === "scrape-company-details") {
      // It will pick URLs from global.companyUrls
      result = await actionFn(page, step);
    } else {
      result = await actionFn(page, step);
    }

    // Store company URLs after scraping URLs
    if (step.action === "scrape-company-urls") {
      global.companyUrls = result;
    }

    // Store company details after scraping details
    if (step.action === "scrape-company-details") {
      global.companyDetails = result;
    }
  }


  // for (const step of config.instructions) {
  //   const actionFn = ACTIONS[step.action];
  //   if (!actionFn) continue;

  //   const result = await actionFn(page, step);

  //   // Optional: store company URLs in a global variable
  //   if (step.action === "scrape-company-urls") {
  //     global.companyUrls = result; // available for later steps
  //   }
  // }

  console.log("✅ All actions completed!");
  // await browser.close();
};

runScraper();