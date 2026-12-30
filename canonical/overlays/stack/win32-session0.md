# Stack Overlay: Windows 10/11 x64 & Session 0 Services
- Host target: Intel Core i5, NVIDIA RTX 3060 6 GB VRAM (hard ceiling <= 5.2 GB), 32 GB RAM, NVMe.
- Process tree isolation via Windows Job Objects (`TerminateJobObject`) and `dcg` SIMD guard.
- Desktop QA via `uiautomation-rs` + `xcap` + `dssim-core` Golden Master.
