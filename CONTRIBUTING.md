# Helping with H1B Heights

Thank you for looking. People may use this site to make real decisions, so being right matters more than being fast.

## Report a problem

Open an issue. Say what job title, salary and place you typed, what you saw, and what you expected. **Leave out personal details**, such as your name, your employer or anything about your visa case.

## Add a job title

Open `site/titles.js` and add a line with the title and the occupation codes it could be, most likely first. You can look up codes at https://www.onetonline.org.

## Change the code

1. Fork the repository and make a branch.
2. Run the site as the README shows. There is nothing to install or build.
3. Check your change on a wide window and at phone width.
4. Open a pull request that says what changed and why.

A few rules keep the site trustworthy:

- Link an official source for any rule, date or number.
- Mark guesses and estimates as such, on the page itself.
- Use plain words. Many visitors read English as a second language.
- Send nothing about the visitor anywhere. No trackers, and no files loaded from other sites.
- Never add names or contact details of people from the government files.

## Changing style.css or a script

Browsers keep these files for a few hours. When you change one, raise the `?v=` number next to it in `site/index.html`, so returning visitors get the new version straight away.
