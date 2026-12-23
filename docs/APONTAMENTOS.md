# Arquivo de apontamentos

Contrato entre a skill de conferência (`conferencia-despesas-siga`), que gera o arquivo, e a extensão, que preenche o formulário **Não conformidade** da verificação do Conselho Fiscal.

Um arquivo JSON (UTF-8) por casa de oração e competência, com as evidências dentro dele: `Apontamentos_VILA-CISPER_11-2026.json`.

```json
{
  "formato": "siga-apontamentos",
  "versao": 1,
  "competencia": "11/2026",
  "casa": "BR 21-0256 - VILA CÍSPER",
  "apontamentos": [
    {
      "lancamento": "154108",
      "item": "04.03",
      "reincidencia": false,
      "dataDocumento": "21/11/2026",
      "numeroDocumento": "23662",
      "observacao": "Despesa lançada como [3027 - Alimentação e Refeição] porém os itens da NF não se enquadram nessa natureza.",
      "conferir": "",
      "evidencia": { "nome": "Evidencia_154108_04-03.jpg", "tipo": "image/jpeg", "base64": "..." }
    }
  ]
}
```

| Campo             | Vai para o formulário | Regra                                                                                                               |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `competencia`     | -                     | `MM/AAAA`, o mês de trabalho das despesas. Com a casa, localiza a verificação.                                      |
| `casa`            | -                     | Como no SIGA, com o código `BR 00-0000`. A extensão não preenche se a verificação aberta for de outra casa.         |
| `lancamento`      | -                     | Nº do lançamento da despesa, para identificar no painel.                                                            |
| `item`            | Item de Verificação   | Código `00.00` do catálogo do SIGA. Vazio = quem revisa escolhe.                                                    |
| `reincidencia`    | Reincidência?         | `true` ou `false`.                                                                                                  |
| `dataDocumento`   | Data Documento        | `dd/mm/aaaa`, a data impressa no documento ou, nos casos de item 07.01, o último dia do mês da competência da nota. |
| `numeroDocumento` | N Documento           | Número do documento. Pode ficar vazio.                                                                              |
| `observacao`      | Observação            | Obrigatória.                                                                                                        |
| `conferir`        | -                     | Aviso para quem revisa, mostrado no cartão ao lado do formulário. Não vai para o SIGA.                              |
| `evidencia`       | Anexos                | JPEG, PNG ou PDF em base64, ou `null`.                                                                              |

Um lançamento com mais de um problema gera um apontamento por item. O mesmo lançamento, item e documento não pode se repetir no arquivo.

A validação está em `src/domain/findings.js`. Mudança incompatível no formato: aumente `versao` aqui, na extensão e na skill.
