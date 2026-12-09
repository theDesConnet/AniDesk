{
  description = "AniDesk desktop client";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs =
    { self, nixpkgs }:
    let
      lib = nixpkgs.lib;
      electronVersion = (builtins.fromJSON (builtins.readFile ./package-lock.json)).packages."node_modules/electron".version;
      # Use the same Electron release as the npm build, including its security patches.
      electronFor = pkgs:
        pkgs.callPackage "${nixpkgs}/pkgs/development/tools/electron/binary/generic.nix" { }
          electronVersion
          {
            x86_64-linux = "c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c";
            aarch64-linux = "1943c907c218ad10579a0cab7b2a0e19c4ad3c3c0206f571de58b1cdba536213";
            headers = "sha256-Mp0OCoz7X3xbYsidekDfrYMh1VLecjPr7C+VmG71ZkY=";
          };
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = lib.genAttrs systems;
    in
    {
      packages = forAllSystems (
        system:
        let
          pkgs = import nixpkgs { inherit system; };
          electron = electronFor pkgs;
        in
        {
          default = self.packages.${system}.anidesk;

          anidesk = pkgs.buildNpmPackage rec {
            pname = "anidesk";
            version = "0.0.1-beta.8";

            src = ./.;
            npmDepsHash = "sha256-YO9a06exAJKsWXINyGo9VZz7OzOBbR1V3OsGZ4KveA8=";
            npmBuildScript = "build";
            makeCacheWritable = true;

            env.ELECTRON_SKIP_BINARY_DOWNLOAD = "1";

            nativeBuildInputs = [
              pkgs.copyDesktopItems
              pkgs.makeWrapper
            ];

            installPhase = ''
              runHook preInstall

              mkdir -p $out/bin $out/share/anidesk $out/share/pixmaps

              cp -r package.json src public node_modules $out/share/anidesk/
              install -Dm644 public/assets/icons/anidesk-icon.png $out/share/pixmaps/anidesk.png

              makeWrapper ${lib.getExe electron} $out/bin/anidesk \
                --add-flags "$out/share/anidesk" \
                --set ELECTRON_FORCE_IS_PACKAGED 1 \
                --run "cd $out/share/anidesk"

              runHook postInstall
            '';

            desktopItems = [
              (pkgs.makeDesktopItem {
                name = "anidesk";
                exec = "anidesk %U";
                icon = "anidesk";
                desktopName = "AniDesk";
                genericName = "Anime desktop client";
                categories = [
                  "AudioVideo"
                  "Video"
                ];
              })
            ];

            meta = {
              description = "Unofficial desktop client of Anixart";
              homepage = "https://github.com/theDesConnet/AniDesk";
              license = lib.licenses.gpl2Only;
              mainProgram = "anidesk";
              platforms = systems;
            };
          };
        }
      );

      apps = forAllSystems (
        system:
        {
          default = {
            type = "app";
            program = "${self.packages.${system}.default}/bin/anidesk";
            meta.description = "Run AniDesk";
          };
        }
      );

      devShells = forAllSystems (
        system:
        let
          pkgs = import nixpkgs { inherit system; };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs
              (electronFor pkgs)
            ];

            ELECTRON_SKIP_BINARY_DOWNLOAD = "1";
          };
        }
      );

      nixosModules.default =
        { pkgs, ... }:
        let
          system = pkgs.stdenv.hostPlatform.system;
        in
        {
          environment.systemPackages = [
            self.packages.${system}.default
          ];
        };
    };
}
