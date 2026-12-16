/* Configuração da nuvem (Firebase Realtime Database + Authentication). Passo a passo no README, seção "Conta, vários torneios e nuvem".
   Estes dois valores NÃO são segredos (são identificadores públicos do projeto); quem protege os dados são as regras do banco.
   Deixe vazio para desativar o recurso: o sistema continua funcionando 100% offline, só neste aparelho. */
const FIREBASE={
  apiKey:'AIzaSyCka54yHHwSY261U4V47ESBYobhPQVCFt4',                        // Configurações do projeto > Geral > Seus apps > apiKey
  databaseURL:'https://torneio-futevolei-a4d59-default-rtdb.firebaseio.com', // URL do Realtime Database
  authDomain:'torneio-futevolei-a4d59.firebaseapp.com'                       // usado só pelo login com Google
  // authURL / tokenURL: opcionais, só para apontar para um Firebase de teste (tests/fake-firebase.js)
};
