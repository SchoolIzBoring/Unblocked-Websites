
![Logo](https://raw.githubusercontent.com/SchoolIzBoring/Unblocked-Websites/main/logo.png)


# Unblocked Websites

Unblocked Websites is an Open Source tool Website for school that includes games, proxies, tools, and more



## Demo
schoolizboring.github.io/Unblocked-Websites/

## Local Scramjet browser

The Browser page provides a local Scramjet-powered view for DuckDuckGo and the
proxy sites listed on the Proxies page, with fullscreen support and in-app tabs.
Links targeting a new tab open in another in-app Scramjet tab. Popup-based
HTTP(S) popups also open in-app and retain an opener reference, though sites
that require a browser-native popup may still behave differently. To run it
locally, install Node.js 20.19+ and run:

```sh
npm install
npm run dev
```

Open `http://localhost:8080/browser.html`. The Wisp transport listens only on
loopback and is proxied through the local web server. The Scramjet dependencies
are licensed under AGPL-3.0-only; review their license terms before distributing
an application that includes them. The local browser page sends COOP/COEP headers
to enable cross-origin isolation without changing headers on the other site pages.

## Authors

- [@SchoolIzBoring](https://github.com/SchoolIzBoring)


## License

[MIT](https://choosealicense.com/licenses/mit/)

