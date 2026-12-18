import fs from "node:fs";
import { fileURLToPath } from "node:url";

const semverPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function syncReleaseVersion(releaseTag, cwd = process.cwd()) {
  if (!/^v/.test(releaseTag ?? "") || !semverPattern.test(releaseTag.slice(1))) {
    throw new Error(`RELEASE_TAG must be a v-prefixed exact SemVer, got ${releaseTag ?? "(missing)"}.`);
  }

  const version = releaseTag.slice(1);
  const packagePath = `${cwd}/package.json`;
  const lockPath = `${cwd}/package-lock.json`;
  const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));

  pkg.version = version;
  lock.version = version;
  if (lock.packages?.[""]) lock.packages[""].version = version;

  fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);

  return version;
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  const releaseTag = process.env.RELEASE_TAG;
  try {
    console.log(syncReleaseVersion(releaseTag));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
