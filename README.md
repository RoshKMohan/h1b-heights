# H1B Heights

**Find your best H-1B odds, and the companies that file for them.**

Type a job title and a salary. H1B Heights shows which H-1B wage level it reaches in every US county, who files for H-1B workers in that job, and which employers likely skip the lottery. It is free, with no account and no tracking.

**Website:** https://h1bheights.com (launching soon)

![The map zoomed in on Atlanta, with the pay needed for each wage level](docs/atlanta.png)

## Why this exists

The H-1B lottery now gives more entries to jobs with a higher wage level. A Level 4 job gets four entries, and a Level 1 job gets one. On the map, the places where your offer reaches a higher level rise up. That is where the name comes from.

Your level depends on your job, your salary and where the job is. So the same offer can be Level 2 in one city and Level 4 in another. All of the data is public, but it sits in large government files that are hard to use when you are trying to decide on an offer.

This project puts it on one map, in plain language.

I'm a full-time MBA student at Georgia Tech, and for international students like me, this is our reality. I wanted to build something that helps. It can't make the process itself easier, but it can make things easier to see, so we can plan properly.

## Who it is for

- International students who are about to graduate, or who are looking for a first job in the US
- People on OPT or STEM OPT who are planning for the lottery
- Anyone comparing offers in different cities
- University career and international offices that help them

You do not need an offer to use it. A guess at the salary is fine.

## What you can do with it

- See your wage level, your lottery entries and the government's projected chance
- Compare today's levels with an estimate of the higher ones that start on February 9, 2027
- Fly to any county, see the pay for each level, and compare it with your own job location
- See how much more pay would reach the next level
- Find companies that filed for H-1B workers in your job, and the pay they listed
- Find universities and research groups that likely do not need the lottery
- Copy your result, with your salary left out unless you choose to include it

![The map showing where companies filed for H-1B workers](docs/companies.png)

## What it cannot tell you

- **It cannot promise a result.** The chances are government projections, and they change every year.
- **A filing is not a job.** It means a company got approval to seek an H-1B worker. It does not prove that someone was hired, or that the company will sponsor you.
- **"Likely skips the lottery" is a guess** from the employer's name and industry. Ask the employer.
- **The February 2027 levels are an estimate** until the official tables come out.
- **It is not legal advice.** Talk to an immigration attorney or your school's international office about your own case.

## Privacy

Everything runs in the visitor's browser. What they type is never sent anywhere. The open tab remembers it after a refresh and forgets it when it closes.

## Run it on your computer

    cd site
    python -m http.server 8000

Then open http://localhost:8000. To publish, upload the `site` folder to a static host. `site/_headers` holds the security settings for Cloudflare Pages.

## Update the wages (every July)

1. Download the new wage files from https://flag.dol.gov/wage-data/wage-data-downloads and unzip them.
2. `python build/wages.py path/to/the/files site/data`. It checks every wage against the original and prints anything that does not match.
3. Change the dates in `site/index.html`.

## Update the companies (every quarter)

1. Download the four newest "LCA_Disclosure_Data" files from https://www.dol.gov/agencies/eta/foreign-labor/performance in a browser. Each one covers three months.
2. `python build/read_lca.py <folder with the files> <empty folder>`. Contact people in the files are skipped.
3. `python build/sponsors.py <that folder> site/data`. Add `--review` to print who is counted as likely lottery-exempt, and read that list.
4. Change the dates in `site/app.js` and `site/index.html`.

Only certified H-1B filings that ask for at least one new hire are counted. "Likely skips the lottery" is a guess from the industry code and the name. The rules for it are in `build/sponsors.py`.

State names sit where `build/states.mjs` puts them. Run it again only if the county shapes change.

The city names you see up close come from GeoNames (CC BY 4.0) through `build/cities.mjs`. The command to rebuild them is at the top of that file.

ZIP codes come from the npm package `zipcodes` through `build/zips.mjs`. A ZIP code that crosses a county line is matched to one county.

To add a job title, add a line to `site/titles.js`.

## How the numbers work

- Yearly wages are the hourly wages times 2,080. The level is the highest one the salary meets or beats.
- The February 9, 2027 view is an estimate. Today's level 1 and level 4 are the averages of the lowest-paid third and the rest. A log-normal curve through them gives the 34th and 88th percentiles, and levels 2 and 3 are evenly spaced between those, as the rule says (91 FR 82032). Put in the averages from the rule, it gives $94,237, $122,256, $150,275 and $178,294; the government's own figures are $97,746, $123,212, $147,333 and $175,464. Replace it when the official tables come out.
- When a job title fits several codes, the page shows the range until the visitor picks one.
- The chances (15, 31, 46 and 61 percent) are the projections in the DHS final rule, 90 FR 60864. They are not shown for the February view. When USCIS publishes the results for each level, use those.
- Occupations where the government publishes a single figure have no levels and are shown as such.

## Help out

You do not need to write code. The most useful things right now:

- **Tell us when something is wrong.** A job title that finds the wrong occupation, or an employer that should or should not be marked as likely exempt
- **Add job titles** people really use, in `site/titles.js`
- **Check the wording** if you work in immigration or student advising

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

Ideas for later: how many lottery tries you have left, typical rent next to each level, and what to do if you are not picked.

## Sources

- **Wages:** US Department of Labor, Office of Foreign Labor Certification, July 2026 to June 2027
- **Companies:** US Department of Labor, labor condition application files, October 2025 to September 2026
- **County shapes:** US Census Bureau 2022, through [loganpowell/census-geojson](https://github.com/loganpowell/census-geojson)
- **Cities:** GeoNames (CC BY 4.0)
- **ZIP codes:** the npm package `zipcodes` (BSD)

Drawn with three.js and topojson. Not connected to any government agency.

## Credits and license

Made by [Rosh Mohan](https://github.com/RoshKMohan), built with Claude. The code is under the MIT license, see [LICENSE](LICENSE). Other people's work keeps its own license, listed in [site/vendor/LICENSES.txt](site/vendor/LICENSES.txt).
