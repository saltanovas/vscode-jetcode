# JetCode Themes

JetCode Themes is a collection of JetBrains-inspired colour themes. The only theme so far is **Darcula IntelliJ**, a port of IntelliJ IDEA’s Darcula with a few personal tweaks.

![Java syntax highlighting in Darcula IntelliJ](images/darcula.png)

## Language support

The theme works with VS Code’s built-in grammars. JetCode adds custom highlighting for Java annotations and uses semantic tokens from [Red Hat Java](https://marketplace.visualstudio.com/items?itemName=redhat.java) to distinguish fields, static methods and enum members.

Optional extensions provide additional TextMate scopes and semantic tokens. Coverage for GraphQL, HCL, Kotlin, Rust and Terraform remains unverified.

| Language or format                       | Optional extension ID                      |
| ---------------------------------------- | ------------------------------------------ |
| Docker Bake (HCL)                        | `docker.docker`                            |
| Go modules                               | `golang.go`                                |
| GraphQL                                  | `GraphQL.vscode-graphql-syntax`            |
| HCL                                      | `HashiCorp.HCL`                            |
| Java, Java properties, Gradle Kotlin DSL | `redhat.java`                              |
| JavaScript, TypeScript, TSX              | `ms-vscode.vscode-typescript-next`         |
| Kotlin                                   | `JetBrains.kotlin-server` or `fwcd.kotlin` |
| Python                                   | `ms-python.vscode-pylance`                 |
| Rust                                     | `rust-lang.rust-analyzer`                  |
| Terraform                                | `HashiCorp.terraform`                      |
| TOML                                     | `tamasfe.even-better-toml`                 |
| XML with embedded JavaScript             | `local.xmljs`                              |
| YAML                                     | `redhat.vscode-yaml`                       |
