param([string]$Action,[string]$Payload)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
try {
$p=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Payload))|ConvertFrom-Json
if($Action -eq 'list'){
$result=@(Get-CimInstance Win32_Printer|ForEach-Object{@{name=$_.Name;driver=$_.DriverName;port=$_.PortName;offline=[bool]$_.WorkOffline;status=[int]$_.PrinterStatus}})
ConvertTo-Json -InputObject $result -Compress;exit
}
if($Action -eq 'queue'){
$result=@(Get-PrintJob -PrinterName $p.name|ForEach-Object{@{id=$_.ID;status=[string]$_.JobStatus;document=$_.DocumentName}})
ConvertTo-Json -InputObject $result -Compress;exit
}
if($p.mode -eq 'raw'){
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class RawPOS{
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public class DOC{[MarshalAs(UnmanagedType.LPWStr)]public string name;[MarshalAs(UnmanagedType.LPWStr)]public string output=null;[MarshalAs(UnmanagedType.LPWStr)]public string type="RAW";}
[DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool OpenPrinter(string n,out IntPtr h,IntPtr d);
[DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)]static extern int StartDocPrinter(IntPtr h,int l,[In]DOC d);
[DllImport("winspool.drv",SetLastError=true)]static extern bool WritePrinter(IntPtr h,byte[] b,int n,out int written);
[DllImport("winspool.drv",SetLastError=true)]static extern bool EndDocPrinter(IntPtr h);
[DllImport("winspool.drv")]static extern bool ClosePrinter(IntPtr h);
static void Check(bool ok){if(!ok)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());}
public static int Send(string name,string title,byte[] bytes){IntPtr h;Check(OpenPrinter(name,out h,IntPtr.Zero));try{int id=StartDocPrinter(h,1,new DOC{name=title});Check(id!=0);try{int written;Check(WritePrinter(h,bytes,bytes.Length,out written));if(written!=bytes.Length)throw new Exception("Partial write; output uncertain");}finally{Check(EndDocPrinter(h));}return id;}finally{ClosePrinter(h);}}
}
"@
$id=[RawPOS]::Send($p.name,$p.title,[Convert]::FromBase64String($p.raw))
@{status='submitted';spoolerId=$id;detail='Windows spooler accepted RAW bytes. Physical output unconfirmed.'}|ConvertTo-Json -Compress
}else{
Add-Type -AssemblyName System.Drawing
$doc=New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName=$p.name
if(-not $doc.PrinterSettings.IsValid){throw 'Invalid Windows printer driver.'}
$doc.DocumentName=$p.title
$doc.PrintController=New-Object System.Drawing.Printing.StandardPrintController
$isA4=$p.width -eq 210
$width=if($isA4){827}elseif($p.width -eq 58){228}else{315}
$height=if($isA4){1169}else{1100}
$paperName=if($isA4){'A4'}else{'POS receipt'}
$doc.DefaultPageSettings.PaperSize=New-Object System.Drawing.Printing.PaperSize($paperName,$width,$height)
$margin=if($isA4){40}else{8}
$doc.DefaultPageSettings.Margins=New-Object System.Drawing.Printing.Margins($margin,$margin,$margin,$margin)
$script:lines=@($p.text -split [char]10)
$script:lineIndex=0
$fontSize=if($isA4){11}else{8}
$boldSize=if($isA4){12}else{9}
$font=New-Object System.Drawing.Font('Consolas',$fontSize)
$bold=New-Object System.Drawing.Font('Consolas',$boldSize,[System.Drawing.FontStyle]::Bold)
$doc.add_PrintPage({
param($sender,$e)
$y=[single]$e.MarginBounds.Top
while($script:lineIndex -lt $script:lines.Count){
$line=$script:lines[$script:lineIndex]
$f=if($line -match 'ORDER #:| KOT |^\d+ x '){$bold}else{$font}
$height=$f.GetHeight($e.Graphics)+3
if($y+$height -gt $e.MarginBounds.Bottom){$e.HasMorePages=$true;return}
$e.Graphics.DrawString($line,$f,[System.Drawing.Brushes]::Black,[single]$e.MarginBounds.Left,$y)
$y+=$height
$script:lineIndex++
}
$e.HasMorePages=$false
})
try{$doc.Print()}finally{$font.Dispose();$bold.Dispose();$doc.Dispose()}
@{status='submitted';spoolerId=$null;detail='Windows driver returned. Physical output unconfirmed.'}|ConvertTo-Json -Compress
}
}catch{[Console]::Error.WriteLine($_.Exception.Message);exit 1}
