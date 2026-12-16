{ pkgs, packages }:
with packages;
{
  system = [
    atomiutils
  ];

  dev = [
    pls
    git
    swagger_typescript_api
    mirrord
  ];

  infra = [
    atomiutils
    infrautils # helm (+ yq) for scripts/ci/helm.sh and publish-helm.sh
  ];

  main = [
    infisical
    bun
  ];

  lint = [
    # core
    treefmt
    gitlint
    shellcheck
    sg
  ];

  releaser = [
    sg
  ];
}
