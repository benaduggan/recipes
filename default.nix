{ pkgs ? import
    (fetchTarball {
      # nixup: pin=jpetrucciani/nix;
      name = "jpetrucciani-2026-11-28";
      url = "https://github.com/jpetrucciani/nix/archive/eb6c5dd0db8a64afc3937aeeff415dded2aa8267.tar.gz";
      sha256 = "178f0s2jmpmlg4q5krrm69qs88xaby4d39qlpdj7mgqc2rkqf7b2";
    })
    { }

}:
let
  name = "recipes";
  node = pkgs.nodejs_22;

  envVars = {
    NIXUP = "0.0.15";
  };
  tools = with pkgs; {
    cli = [
      jfmt
      nixup
    ];
    node = [ node ];
    scripts = pkgs.lib.attrsets.attrValues scripts;
  };

  scripts = with pkgs; { };
  paths = pkgs.lib.flatten [ (builtins.attrValues tools) ];
  env = pkgs.buildEnv {
    inherit name paths; buildInputs = paths;
  };
in
(env.overrideAttrs (old: {
  inherit name;
  env = (old.env or { }) // envVars;
})) // { inherit scripts; }
