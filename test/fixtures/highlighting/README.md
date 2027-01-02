# Darcula highlighting checks

Open each sample in VS Code with Darcula IntelliJ and the relevant language provider active. Use **Developer → Inspect Editor Tokens and Scopes** to check the token at the cursor.

| Sample | Expected | Watch for |
| --- | --- | --- |
| Java | Teal generic `T`, purple record components, orange string escapes, underlined Javadoc tags | Keep `name()` gold and `name =` neutral. Constructor calls stay neutral. The parameter `item` stays neutral beside purple `this.item`. |
| TypeScript and JavaScript | Italic static `LIMIT` at declaration and use. Teal `T` in TypeScript | Ordinary object keys and instance fields retain their existing styles. |
| Python with Pylance | Purple `LIMIT` and `self.value` member names | The parameter on the right of `self.value = value` stays neutral. |
| Go with gopls semantic tokens enabled | Teal `T` and purple `Value` | `Box`, `Read` and `b` keep their syntax colours. |
| Log | Grey dates and `TRACE`, blue `DEBUG` and numbers, green `INFO` and strings, amber `WARN`, bold red `ERROR`, red exception names, light grey stack frames | The message text stays neutral. |

Repeat the Java check with semantic highlighting disabled. Annotation keys, escapes and Javadoc tags should still use the same styles.
