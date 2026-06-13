import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI, PINATA_JWT, ALCHEMY_API_KEY } from './contractConfig';
import './App.css';

function App() {
  const [account, setAccount] = useState('');
  const [nftItems, setNftItems] = useState([]);
  const [myNfts, setMyNfts] = useState([]); 
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('market'); // 'market', 'my-nfts', atau 'mint'

  // STATE NOTIFIKASI ELEGAN (Menggantikan "localhost says")
  const [notif, setNotif] = useState({ tampil: false, pesan: '', tipe: 'info' });

  // State Detail Modal Pop-up
  const [selectedNftDetails, setSelectedNftDetails] = useState(null);

  // Form Minting + Preview Gambar
  const [nftName, setNftName] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  // Form Jual NFT (Diproses langsung via Modal dari halaman NFT Saya)
  const [listContractAddress, setListContractAddress] = useState(''); 
  const [listTokenId, setListTokenId] = useState('');
  const [listPrice, setListPrice] = useState('');

  // FUNGSI PEMICU NOTIFIKASI KUSTOM
  const beriTahu = (pesan, tipe = 'info') => {
    setNotif({ tampil: true, pesan, tipe });
    
    // Jika bukan notifikasi proses/loading, otomatis tutup dalam 4 detik
    if (tipe !== 'proses') {
      setTimeout(() => {
        setNotif(prev => ({ ...prev, tampil: false }));
      }, 4000);
    }
  };

  const tutupNotif = () => {
    setNotif(prev => ({ ...prev, tampil: false }));
  };

  // HANDLE PREVIEW GAMBAR SAAT DIUPLOAD
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    setSelectedFile(file);
    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl('');
    }
  };

  // FUNGSI UNTUK MEMASTIKAN USER BERADA DI JARINGAN SEPOLIA
  const pastikanJaringanSepolia = async (provider) => {
    const network = await provider.getNetwork();
    if (network.chainId !== 11155111) {
      try {
        await window.ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0xaa36a7' }], 
        });
      } catch (error) {
        beriTahu("Harap ubah jaringan MetaMask Anda ke Sepolia Test Network!", "gagal");
        throw new Error("Salah Jaringan");
      }
    }
  };

  // HUBUNGKAN WALLET METAMASK
  const connectWallet = async () => {
    if (window.ethereum) {
      try {
        setLoading(true);
        const provider = new ethers.providers.Web3Provider(window.ethereum);
        await pastikanJaringanSepolia(provider); 

        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        setAccount(accounts[0]);
        beriTahu("Dompet MetaMask Berhasil Terhubung!", "sukses");
      } catch (error) {
        console.error(error);
        beriTahu("Gagal menghubungkan dompet.", "gagal");
      } finally {
        setLoading(false);
      }
    } else {
      beriTahu("MetaMask tidak terdeteksi! Silakan instal ekstensi MetaMask.", "gagal");
    }
  };

  const disconnectWallet = () => {
    setAccount('');
    setView('market');
    setSelectedNftDetails(null);
    beriTahu("Dompet terputus.", "info");
  };

  // GATEWAY CONVERTER UNTUK IPFS URL
  const konversiIpfsKeHttp = (url) => {
    if (!url) return "https://via.placeholder.com/150";
    if (url.startsWith("ipfs://")) {
      return `https://ipfs.io/ipfs/${url.replace("ipfs://", "")}`;
    }
    return url;
  };

  // UNGHAH ASSET KE PINATA IPFS
  const uploadToPinata = async () => {
    if (!selectedFile || !nftName) throw new Error("Nama dan file gambar wajib diisi!");

    const formData = new FormData();
    formData.append('file', selectedFile);

    const fileResponse = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${PINATA_JWT}` },
      body: formData
    });
    
    if (!fileResponse.ok) throw new Error("Gagal mengunggah gambar ke Pinata IPFS.");
    const fileData = await fileResponse.json();
    
    const imageIpfsUri = `https://ipfs.io/ipfs/${fileData.IpfsHash}`;

    const metadata = {
      name: nftName,
      description: "Aset NFT Terverifikasi Blockchain Bursa Hub",
      image: imageIpfsUri 
    };

    const jsonResponse = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${PINATA_JWT}`
      },
      body: JSON.stringify(metadata)
    });
    
    if (!jsonResponse.ok) throw new Error("Gagal mengunggah metadata JSON.");
    const jsonData = await jsonResponse.json();
    return `https://ipfs.io/ipfs/${jsonData.IpfsHash}`;
  };

  // FITUR 1: MINTING NFT BARU
  const handleMintNFT = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider); 

      beriTahu("Mengunggah aset gambar dan metadata ke IPFS Pinata...", "proses");
      const tokenURIFinal = await uploadToPinata();

      beriTahu("Menunggu tanda tangan persetujuan pembuatan NFT di MetaMask...", "proses");
      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.mintNFT(nftName, tokenURIFinal);
      beriTahu("Menunggu konfirmasi blok transaksi minting...", "proses");
      await tx.wait();

      beriTahu(`Sukses! NFT "${nftName}" berhasil dicetak ke Blockchain.`, "sukses");
      setNftName('');
      setSelectedFile(null);
      setPreviewUrl('');
      setView('my-nfts');
      loadMyNFTs();
    } catch (error) {
      console.error(error);
      beriTahu("Proses pencetakan NFT gagal.", "gagal");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 2: LISTING NFT UNTUK DIJUAL
  const handleListNFT = async (e) => {
    if (e) e.preventDefault();
    if (!listTokenId || !listPrice) return beriTahu("Harap tentukan harga penawaran NFT!", "info");
    const targetContract = listContractAddress.trim() || CONTRACT_ADDRESS;

    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      const signer = provider.getSigner();
      const erc721Abi = [
        "function setApprovalForAll(address operator, bool approved) external",
        "function isApprovedForAll(address owner, address operator) view returns (bool)"
      ];

      const nftContract = new ethers.Contract(targetContract, erc721Abi, signer);
      const userAddress = await signer.getAddress();
      
      const isApproved = await nftContract.isApprovedForAll(userAddress, CONTRACT_ADDRESS);

      if (!isApproved) {
        beriTahu("Harap berikan izin akses (Approve) penjualan NFT Anda di MetaMask...", "proses");
        const approveTx = await nftContract.setApprovalForAll(CONTRACT_ADDRESS, true);
        await approveTx.wait();
      }

      beriTahu("Mendaftarkan NFT ke bursa pasar eksekusi...", "proses");
      const marketplaceContract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const hargaWei = ethers.utils.parseEther(listPrice);

      const tx = await marketplaceContract.listNFT(targetContract, listTokenId, hargaWei);
      beriTahu("Memproses pemindahan hak ke kontrak bursa...", "proses");
      await tx.wait();

      beriTahu("Sukses! NFT berhasil dipajang di pasar etalase.", "sukses");
      setListContractAddress('');
      setListTokenId('');
      setListPrice('');
      setSelectedNftDetails(null); 
      setView('market');
      loadMarketplace();
    } catch (error) {
      console.error(error);
      beriTahu("Gagal melakukan listing aset ke pasar.", "gagal");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 3: BELI NFT DARI ETALASE
  const handleBuyNFT = async (marketItemId, hargaEth) => {
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      beriTahu(`Menunggu konfirmasi pembayaran sebesar ${hargaEth} ETH...`, "proses");
      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.buyNFT(marketItemId, {
        value: ethers.utils.parseEther(hargaEth)
      });
      beriTahu("Sedang memproses kepemilikan baru di Ethereum network...", "proses");
      await tx.wait();

      beriTahu("Pembelian Berhasil! Item sekarang ada di koleksi Anda.", "sukses");
      setView('my-nfts');
      loadMyNFTs();
    } catch (error) {
      console.error(error);
      beriTahu("Transaksi pembelian dibatalkan oleh pengguna.", "gagal");
    } finally {
      setLoading(false);
    }
  };

  // FITUR 4: DELIST (TARIK DARI PASAR)
  const handleDelistNFT = async (marketItemId) => {
    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      await pastikanJaringanSepolia(provider);

      beriTahu("Memproses pembatalan listing di MetaMask...", "proses");
      const signer = provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      const tx = await contract.delistNFT(marketItemId);
      await tx.wait();

      beriTahu("Aset NFT berhasil ditarik dari pasar.", "sukses");
      loadMarketplace();
    } catch (error) {
      console.error(error);
      beriTahu("Gagal menarik aset dari peredaran pasar.", "gagal");
    } finally {
      setLoading(false);
    }
  };

  // MEMBACA DAN FORMAT DATA ITEM PASAR
  const loadMarketplace = async () => {
    if (!window.ethereum) return;
    try {
      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const network = await provider.getNetwork();
      if (network.chainId !== 11155111) return;

      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const data = await contract.fetchMarketItems();
      const cleanApiKey = ALCHEMY_API_KEY ? ALCHEMY_API_KEY.trim() : '';

      const erc721AbiMinimal = ["function tokenURI(uint256 tokenId) view returns (string)"];

      const formattedItems = await Promise.all(data.map(async (item) => {
        const priceInEth = ethers.utils.formatEther(item.price);
        const tokenIdStr = item.tokenId.toString();
        
        let namaNft = `NFT #${tokenIdStr}`;
        let gambarNft = "https://via.placeholder.com/150";
        let metadataLoaded = false;

        if (cleanApiKey && !cleanApiKey.includes("MASUKKAN_")) {
          try {
            const url = `https://eth-sepolia.g.alchemy.com/nft/v3/${cleanApiKey}/getNFTMetadata?contractAddress=${item.nftContract}&tokenId=${tokenIdStr}&refreshCache=false`;
            const res = await fetch(url);
            if (res.ok) {
              const nftData = await res.json();
              if (nftData.name) namaNft = nftData.name;
              
              if (nftData.image && nftData.image.cachedUrl) {
                gambarNft = nftData.image.cachedUrl;
              } else if (nftData.image && nftData.image.originalUrl) {
                gambarNft = konversiIpfsKeHttp(nftData.image.originalUrl);
              }
              metadataLoaded = true;
            }
          } catch (alchemyErr) {
            console.log("Alchemy gagal load item pasar, beralih ke RPC...", alchemyErr);
          }
        }

        if (!metadataLoaded) {
          try {
            const nftContractInstance = new ethers.Contract(item.nftContract, erc721AbiMinimal, provider);
            const rawUri = await nftContractInstance.tokenURI(item.tokenId);
            const httpUri = konversiIpfsKeHttp(rawUri);
            const response = await fetch(httpUri);
            const metadata = await response.json();
            if (metadata.name) namaNft = metadata.name;
            if (metadata.image) gambarNft = konversiIpfsKeHttp(metadata.image);
          } catch (rpcErr) {
            console.log("Gagal memuat tokenURI dari kontrak asal:", item.nftContract, tokenIdStr);
          }
        }

        return {
          marketItemId: item.marketItemId.toString(),
          contractAddress: item.nftContract, 
          tokenId: tokenIdStr,
          seller: item.seller,
          owner: item.owner,
          price: priceInEth,
          name: namaNft,
          image: gambarNft
        };
      }));

      setNftItems(formattedItems); 
    } catch (error) {
      console.error("Gagal load marketplace:", error);
    }
  };

  // LOAD NFT SAYA
  const loadMyNFTs = async () => {
    if (!window.ethereum || !account) return;
    
    const cleanApiKey = ALCHEMY_API_KEY ? ALCHEMY_API_KEY.trim() : '';
    let koleksiSaya = [];

    try {
      setLoading(true);
      const provider = new ethers.providers.Web3Provider(window.ethereum);

      if (cleanApiKey && !cleanApiKey.includes("MASUKKAN_")) {
        try {
          const baseUrl = `https://eth-sepolia.g.alchemy.com/nft/v3/${cleanApiKey}/getNFTsForOwner`;
          const params = new URLSearchParams({ owner: account, withMetadata: 'true' });

          const response = await fetch(`${baseUrl}?${params.toString()}`);
          if (response.ok) {
            const data = await response.json();
            
            koleksiSaya = data.ownedNfts.map((nft) => {
              let gambarNft = "https://via.placeholder.com/150";
              if (nft.image && nft.image.cachedUrl) gambarNft = nft.image.cachedUrl;
              else if (nft.image && nft.image.originalUrl) gambarNft = konversiIpfsKeHttp(nft.image.originalUrl);
              else if (nft.raw && nft.raw.metadata && nft.raw.metadata.image) gambarNft = konversiIpfsKeHttp(nft.raw.metadata.image);

              return {
                tokenId: nft.tokenId,
                contractAddress: nft.contract.address,
                name: nft.name || nft.contract.name || `NFT #${nft.tokenId}`,
                image: gambarNft
              };
            });
          }
        } catch (alchemyErr) {
          console.log("Alchemy delay, beralih ke direct scan...", alchemyErr);
        }
      }

      if (koleksiSaya.length === 0) {
        const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
        let idToken = 1;
        let scanBerjalan = true;

        while (scanBerjalan && idToken <= 30) {
          try {
            const pemilikSah = await contract.ownerOf(idToken);
            if (pemilikSah.toLowerCase() === account.toLowerCase()) {
              let namaNft = `NFT #${idToken}`;
              let gambarNft = "https://via.placeholder.com/150";

              try {
                const rawUri = await contract.tokenURI(idToken);
                const httpUri = konversiIpfsKeHttp(rawUri);
                const response = await fetch(httpUri);
                const metadata = await response.json();
                if (metadata.name) namaNft = metadata.name;
                if (metadata.image) gambarNft = konversiIpfsKeHttp(metadata.image);
              } catch (err) {
                console.log("Gagal memuat metadata ID:", idToken);
              }

              koleksiSaya.push({
                tokenId: idToken.toString(),
                contractAddress: CONTRACT_ADDRESS,
                name: namaNft,
                image: gambarNft
              });
            }
            idToken++;
          } catch (error) {
            scanBerjalan = false; 
          }
        }
      }

      setMyNfts(koleksiSaya);
    } catch (error) {
      console.error("Gagal memuat koleksi NFT:", error);
    } finally {
      setLoading(false);
    }
  };

  const bukaModalListingInstan = (contractAddr, tokenId, nft) => {
    setListContractAddress(contractAddr);
    setListTokenId(tokenId);
    setListPrice('');
    setSelectedNftDetails(nft);
  };

  useEffect(() => {
    loadMarketplace();
    if (window.ethereum) {
      window.ethereum.on('accountsChanged', (accounts) => setAccount(accounts[0] || ''));
      window.ethereum.on('chainChanged', () => window.location.reload());
    }
  }, []);

  useEffect(() => {
    if (account) loadMyNFTs();
    else setMyNfts([]);
  }, [account]);

  return (
    <div className="app-container">
      <div className="content-wrapper">
        
        {/* TOAST NOTIFIKASI KUSTOM ELEGAN (PENGGANTI "LOCALHOST SAYS") */}
        {notif.tampil && (
          <div className={`custom-toast toast-${notif.tipe}`}>
            <div className="toast-body">
              <span className="toast-icon">
                {notif.tipe === 'sukses' && '✅'}
                {notif.tipe === 'gagal' && '❌'}
                {notif.tipe === 'proses' && '⚡'}
                {notif.tipe === 'info' && '🔔'}
              </span>
              <p className="toast-message">{notif.pesan}</p>
            </div>
            {notif.tipe !== 'proses' && (
              <button className="toast-close-btn" onClick={tutupNotif}>&times;</button>
            )}
          </div>
        )}

        {/* NAVBAR */}
        <nav className="navbar">
          <div className="navbar-brand">FIKRI NFT<span>BURSA HUB</span></div>
          
          <div style={{ display: 'flex', gap: '24px' }}>
            <button onClick={() => setView('market')} style={{ background: 'none', border: 'none', color: view === 'market' ? 'var(--accent-neon)' : 'var(--text-secondary)', fontFamily: 'var(--font-body)', fontWeight: '600', fontSize: '1rem', cursor: 'pointer', borderBottom: view === 'market' ? '2px solid var(--accent-neon)' : '2px solid transparent', paddingBottom: '4px' }}>Etalase Pasar</button>
            <button onClick={() => { setView('my-nfts'); if(account) loadMyNFTs(); }} style={{ background: 'none', border: 'none', color: view === 'my-nfts' ? 'var(--accent-neon)' : 'var(--text-secondary)', fontFamily: 'var(--font-body)', fontWeight: '600', fontSize: '1rem', cursor: 'pointer', borderBottom: view === 'my-nfts' ? '2px solid var(--accent-neon)' : '2px solid transparent', paddingBottom: '4px' }}>NFT Saya</button>
            <button onClick={() => setView('mint')} style={{ background: 'none', border: 'none', color: view === 'mint' ? 'var(--accent-neon)' : 'var(--text-secondary)', fontFamily: 'var(--font-body)', fontWeight: '600', fontSize: '1rem', cursor: 'pointer', borderBottom: view === 'mint' ? '2px solid var(--accent-neon)' : '2px solid transparent', paddingBottom: '4px' }}>Mint NFT</button>
          </div>

          {account ? (
            <button onClick={disconnectWallet} className="btn-neon" style={{ background: 'rgba(0, 242, 254, 0.1)', color: 'var(--accent-neon)', border: '1px solid var(--accent-neon)' }}>
              🟢 {account?.slice(0,6)}...{account?.slice(-4)}
            </button>
          ) : (
            <button onClick={connectWallet} className="btn-neon">Hubungkan Wallet</button>
          )}
        </nav>

        {/* VIEW 1: ETALASE MARKETPLACE */}
        {view === 'market' && (
          <main style={{ marginTop: '20px' }}>
            <h2 className="section-title">NFT yang Sedang Dijual</h2>
            <div className="nft-grid">
              {nftItems.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>Belum ada NFT yang dipajang di pasar saat ini.</p> : null}
              {nftItems.map((nft, idx) => (
                <div className="nft-card" key={idx} onClick={() => setSelectedNftDetails(nft)} style={{ cursor: 'pointer' }}>
                  <div className="nft-image-container">
                    <img src={nft.image} alt="NFT" className="nft-image" />
                  </div>
                  <div className="nft-info">
                    <h3 className="nft-title">{nft.name}</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>ID: #{nft.tokenId}</p>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', margin: '4px 0 12px 0' }}>
                      Kontrak: {nft.contractAddress ? `${nft.contractAddress.slice(0,6)}...${nft.contractAddress.slice(-4)}` : "0x00...00"}
                    </p>
                    
                    <div className="nft-meta">
                      <div>
                        <p className="nft-price-label">Harga</p>
                        <p className="nft-price-value">{nft.price} ETH</p>
                      </div>
                      
                      {account && nft.seller && nft.seller.toLowerCase() === account.toLowerCase() ? (
                        <button onClick={(e) => { e.stopPropagation(); handleDelistNFT(nft.marketItemId); }} className="btn-outline" style={{ borderColor: '#ef4444', color: '#ef4444' }} disabled={loading}>
                          Tarik
                        </button>
                      ) : (
                        <button onClick={(e) => { e.stopPropagation(); handleBuyNFT(nft.marketItemId, nft.price); }} className="btn-neon" style={{ padding: '8px 16px', fontSize: '0.85rem' }} disabled={loading}>
                          Beli NFT
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </main>
        )}

        {/* VIEW 2: KOLEKSI NFT SAYA */}
        {view === 'my-nfts' && (
          <main style={{ marginTop: '20px' }}>
            <h2 className="section-title">Koleksi NFT Milik Anda (Dalam Dompet)</h2>
            <div className="nft-grid">
              {!account ? <p style={{ color: 'var(--text-secondary)' }}>Silakan hubungkan wallet Anda terlebih dahulu untuk melihat koleksi.</p> : null}
              {account && myNfts.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>Anda belum memiliki aset NFT aktif di dompet ini.</p> : null}
              {account && myNfts.map((nft, idx) => (
                <div className="nft-card" key={idx} onClick={() => bukaModalListingInstan(nft.contractAddress, nft.tokenId, nft)} style={{ cursor: 'pointer' }}>
                  <div className="nft-image-container">
                    <img src={nft.image} alt="NFT" className="nft-image" />
                  </div>
                  <div className="nft-info">
                    <h3 className="nft-title">{nft.name}</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>ID: #{nft.tokenId}</p>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', margin: '4px 0 14px 0' }}>
                      Kontrak: {nft.contractAddress ? `${nft.contractAddress.slice(0,8)}...` : "0x00..."}
                    </p>
                    
                    <button onClick={(e) => { e.stopPropagation(); bukaModalListingInstan(nft.contractAddress, nft.tokenId, nft); }} className="btn-outline" style={{ width: '100%', display: 'block' }} disabled={loading}>
                      💼 Jual NFT Ini
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </main>
        )}

        {/* VIEW 3: HALAMAN MINT NFT BARU */}
        {view === 'mint' && (
          <main style={{ marginTop: '20px' }}>
            <div className="mint-split-container">
              
              {/* SISI KIRI: PREVIEW IMAGES */}
              <div className="mint-left-panel">
                <div className={`mint-preview-box ${previewUrl ? 'has-image' : ''}`}>
                  {previewUrl ? (
                    <img src={previewUrl} alt="NFT Preview" className="mint-preview-img" />
                  ) : (
                    <div className="mint-placeholder-text">
                      <span style={{ fontSize: '2.5rem', display: 'block', marginBottom: '10px' }}>🖼️</span>
                      Pratinjau Gambar NFT Anda Akan Muncul Di Sini Setelah Berkas Dipilih
                    </div>
                  )}
                </div>
              </div>

              {/* SISI KANAN: INPUT KOLOM NAMA & BERKAS */}
              <div className="mint-right-panel">
                <h3 className="section-title" style={{ fontSize: '1.6rem', marginBottom: '16px' }}>Cetak NFT Baru Anda</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '28px' }}>
                  Aset gambar dan berkas metadata JSON Anda akan otomatis diunggah secara terdesentralisasi langsung ke jaringan IPFS Pinata Node.
                </p>
                
                <form onSubmit={handleMintNFT}>
                  <div className="form-group">
                    <label>Nama NFT</label>
                    <input type="text" className="form-input" placeholder="Contoh: Cyber Soldier #77" value={nftName} onChange={e => setNftName(e.target.value)} required />
                  </div>
                  
                  <div className="form-group">
                    <label>Pilih File Gambar</label>
                    <input type="file" className="form-input" onChange={handleFileChange} accept="image/*" required style={{ padding: '12px' }} />
                  </div>
                  
                  <button type="submit" className="btn-neon" style={{ width: '100%', marginTop: '16px', height: '50px' }} disabled={loading}>
                    🛠️ Mint & Simpan ke Blockchain
                  </button>
                </form>
              </div>

            </div>
          </main>
        )}

        {/* MODAL DETAIL POPUP & INTEGRASI FORM LISTING */}
        {selectedNftDetails && (
          <div className="modal-overlay" onClick={() => setSelectedNftDetails(null)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()}>
              <button className="modal-close" onClick={() => setSelectedNftDetails(null)}>&times;</button>
              
              <div className="modal-body">
                <div className="modal-image-container">
                  <img src={selectedNftDetails.image} alt={selectedNftDetails.name} className="modal-image" />
                </div>
                
                <div className="modal-info">
                  <h2 className="modal-title">{selectedNftDetails.name}</h2>
                  
                  <p className="modal-label">Token ID</p>
                  <p className="modal-value">#{selectedNftDetails.tokenId}</p>
                  
                  <p className="modal-label">Smart Contract Address</p>
                  <p className="modal-value select-all">{selectedNftDetails.contractAddress}</p>
                  
                  {selectedNftDetails.seller && (
                    <>
                      <p className="modal-label">Current Seller</p>
                      <p className="modal-value select-all">{selectedNftDetails.seller}</p>
                    </>
                  )}
                  
                  {selectedNftDetails.price ? (
                    <>
                      <p className="modal-label">Current Valuation</p>
                      <p className="modal-price">{selectedNftDetails.price} ETH</p>
                      
                      <div style={{ marginTop: '24px' }}>
                        {account && selectedNftDetails.seller && selectedNftDetails.seller.toLowerCase() === account.toLowerCase() ? (
                          <button onClick={() => { handleDelistNFT(selectedNftDetails.marketItemId); setSelectedNftDetails(null); }} className="btn-neon" style={{ background: '#ef4444', color: '#fff', width: '100%' }} disabled={loading}>
                            🛑 Tarik Dari Antrean Pasar
                          </button>
                        ) : (
                          <button onClick={() => { handleBuyNFT(selectedNftDetails.marketItemId, selectedNftDetails.price); setSelectedNftDetails(null); }} className="btn-neon" style={{ width: '100%' }} disabled={loading}>
                            🛒 Beli Sekarang Via Sepolia
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    account && (
                      <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px' }}>
                        <h4 style={{ fontFamily: 'var(--font-title)', fontSize: '1.1rem', marginBottom: '12px', color: 'var(--accent-purple)' }}>💼 Jual Aset Ini Ke Pasar</h4>
                        
                        <div className="form-group">
                          <label style={{ fontSize: '0.75rem' }}>Tentukan Harga Jual (ETH)</label>
                          <input 
                            type="text" 
                            className="form-input" 
                            placeholder="Contoh: 0.15" 
                            value={listPrice} 
                            onChange={e => setListPrice(e.target.value)} 
                            required 
                          />
                        </div>
                        
                        <button 
                          onClick={handleListNFT} 
                          className="btn-neon" 
                          style={{ width: '100%', background: 'linear-gradient(135deg, var(--accent-purple) 0%, #6366f1 100%)', color: '#fff' }} 
                          disabled={loading}
                        >
                          🚀 Konfirmasi & Pajang di Marketplace
                        </button>
                      </div>
                    )
                  )}
                </div>
              </div>

            </div>
          </div>
        )}
        
      </div>
    </div>
  );
}

export default App;