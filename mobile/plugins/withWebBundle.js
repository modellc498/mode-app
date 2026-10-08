/**
 * Bundles the static MODE web export (mobile/web, produced by
 * ../scripts/export-native.sh) into the iOS app as a folder resource, so it
 * lands at MODE.app/web and src/server/localServer.ts can serve it.
 */
const fs = require("fs");
const path = require("path");
const { IOSConfig, withDangerousMod, withXcodeProject } = require("expo/config-plugins");

const FOLDER = "web";

function withWebBundle(config, { source = FOLDER } = {}) {
  config = withDangerousMod(config, [
    "ios",
    async (cfg) => {
      const src = path.join(cfg.modRequest.projectRoot, source);
      if (!fs.existsSync(path.join(src, "index.html"))) {
        throw new Error(`[withWebBundle] ${src}/index.html is missing. Run scripts/export-native.sh from the repo root first.`);
      }
      const projectName = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
      const dest = path.join(cfg.modRequest.platformProjectRoot, projectName, FOLDER);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(src, dest, { recursive: true });
      return cfg;
    },
  ]);

  config = withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const projectName = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    // The app group has no path of its own; its children use "<Project>/<file>".
    const relPath = `${projectName}/${FOLDER}`;
    const refs = project.pbxFileReferenceSection();
    const isOurs = (k) => !k.endsWith("_comment") && String(refs[k].path).replace(/"/g, "") === relPath;
    if (!Object.keys(refs).some(isOurs)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: relPath,
        groupName: projectName,
        isBuildFile: true,
        project,
      });
    }
    // A folder reference keeps the directory tree (web/_next/static/...) intact.
    for (const k of Object.keys(refs)) {
      if (isOurs(k)) {
        refs[k].name = `"${FOLDER}"`;
        refs[k].lastKnownFileType = "folder";
        delete refs[k].explicitFileType;
        delete refs[k].fileEncoding;
        refs[k].sourceTree = '"<group>"';
      }
    }
    return cfg;
  });

  return config;
}

module.exports = withWebBundle;
