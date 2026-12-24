# BenchMind 0.4
Licensed under AGPL-3.0-only (see LICENSE).
1. Put this folder in a public GitHub repo named `benchmind`.
2. Actions > Windows installer > Run workflow, then download the artifact and test it.
3. Publish: `git tag v0.1.0 && git push origin v0.1.0`.
4. Replace YOUR_USER in website/index.html and host that folder (e.g. Cloudflare Pages).

The installer bundles arduino-cli (the workflow downloads it). For `npm run tauri dev`, keep arduino-cli on PATH.

## Third-party code
- arduino-cli 1.6.0, GPL-3.0, unmodified, run as a separate program. Source: https://github.com/arduino/arduino-cli/tree/v1.6.0
- Monaco Editor (MIT), uPlot (MIT), Tauri (MIT/Apache-2.0), serialport-rs (MPL-2.0)

## Roadmap
- 0.3 I2C probe (done, untested)
- 0.4 new interface, ESP32/S3 crash and brownout decoder (done, untested)
- 0.5 AI hub: own API key, Anthropic, Gemini, Ollama, LM Studio; keys in OS keychain
- 0.6 closed-loop agent and behavior contracts
- 0.7 MCP server
- 0.8 SPI/UART/ADC/GPIO probes, more boards, PlatformIO, library manager, quirk database
- 0.9 GitHub Copilot, Git, secret scrubbing, Tutor Mode, macOS and Linux
- 1.0 hardware testing, code signing, public launch

